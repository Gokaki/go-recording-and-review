"""Reuse one KataGo analysis process for successive image-review batches.

This transport accepts requests produced by interface/katago_input.py.
Each batch is synchronous; the engine may finish its positions in any order.
"""
from __future__ import annotations

import copy
import json
import os
import queue
import select
import subprocess
import threading
import time
import uuid
from collections import deque


class ProtocolError(RuntimeError):
    pass


class KataGoSession:
    def __init__(self, binary, config, model, *, command=None):
        self._lock = threading.Lock()
        self._serial = 0
        self._prefix = uuid.uuid4().hex[:12]
        self._closed = False
        self.stderr_tail = deque(maxlen=64)
        self._messages = queue.Queue()
        self._fatal = None
        args = command or [str(binary), 'analysis', '-config', str(config), '-model', str(model)]
        self.process = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                        stderr=subprocess.PIPE, text=True, encoding='utf-8',
                                        bufsize=1)
        os.set_blocking(self.process.stdin.fileno(), False)
        self._stdout_thread = threading.Thread(target=self._read_stdout, daemon=True)
        self._stderr_thread = threading.Thread(target=self._read_stderr, daemon=True)
        self._stdout_thread.start(); self._stderr_thread.start()

    def _read_stdout(self):
        try:
            while True:
                line = self.process.stdout.readline(4 * 1024 * 1024 + 1)
                if not line:
                    raise ProtocolError('KataGo output stream ended')
                if len(line) > 4 * 1024 * 1024:
                    raise ProtocolError('KataGo response exceeds 4 MiB')
                if not line.strip():
                    continue
                message = json.loads(line)
                if not isinstance(message, dict):
                    raise ProtocolError('KataGo response must be an object')
                # Intermediate search reports do not complete a requested turn.
                if message.get('isDuringSearch') is True:
                    continue
                self._messages.put(message)
        except (OSError, ValueError, ProtocolError) as error:
            self._fatal = ProtocolError(str(error))
            self._messages.put(self._fatal)

    def _read_stderr(self):
        try:
            for line in self.process.stderr:
                self.stderr_tail.append(line.rstrip()[:2000])
        except (OSError, ValueError):
            pass

    @staticmethod
    def _turns(request):
        moves = request.get('moves')
        if not isinstance(moves, list):
            raise ValueError('moves must be a list')
        turns = request.get('analyzeTurns', [len(moves)])
        if not isinstance(turns, list) or not turns or any(
                type(t) is not int or not 0 <= t <= len(moves) for t in turns):
            raise ValueError('analyzeTurns must identify positions in moves')
        if request.get('action') is not None:
            raise ValueError('This batch method sends analysis requests')
        return set(turns)

    def _write(self, message, deadline):
        payload = (json.dumps(message, allow_nan=False, separators=(',', ':')) + '\n').encode('utf-8')
        offset = 0
        fd = self.process.stdin.fileno()
        while offset < len(payload):
            remaining = deadline - time.monotonic()
            if remaining <= 0 or not select.select([], [fd], [], max(0, remaining))[1]:
                if offset:
                    # A truncated JSON line cannot be reused for later requests.
                    self._fatal = ProtocolError('KataGo input stopped during a JSON line; restart session')
                    self.process.terminate()
                raise TimeoutError('KataGo input write timed out')
            try:
                offset += os.write(fd, payload[offset:])
            except BlockingIOError:
                continue

    def _terminate(self, wire_ids):
        deadline = time.monotonic() + .01
        if self._fatal:
            return
        for wire_id in wire_ids:
            try:
                self._write({'id': 'cancel:' + wire_id, 'action': 'terminate', 'terminateId': wire_id}, deadline)
            except (BrokenPipeError, OSError, ValueError, TimeoutError):
                return

    def query_many(self, requests, timeout=30):
        if not isinstance(requests, list) or not 1 <= len(requests) <= 16:
            raise ValueError('Supply 1 to 16 analysis requests')
        if type(timeout) not in (int, float) or not 0 < timeout <= 600:
            raise ValueError('timeout must be between 0 and 600 seconds')
        deadline = time.monotonic() + timeout
        if not self._lock.acquire(timeout=max(0, deadline-time.monotonic())):
            raise TimeoutError('KataGo session queue timed out')
        try:
            if self._closed:
                raise RuntimeError('KataGo session is closed')
            if self._fatal:
                raise self._fatal
            results = []
            pending = {}
            for original in requests:
                if not isinstance(original, dict) or not isinstance(original.get('id'), str) or not original['id']:
                    raise ValueError('Each request needs a nonempty string id')
                turns = self._turns(original)
                self._serial += 1
                wire = copy.deepcopy(original)
                wire['id'] = f'{self._prefix}:{self._serial}'
                # Validate serialization before any batch member is submitted.
                json.dumps(wire, allow_nan=False)
                result = {'input_id': original['id'], 'request': wire, 'responses': [],
                          'warnings': [], 'error': None}
                results.append(result)
                pending[wire['id']] = (result, turns)
            if sum(len(t) for _, t in pending.values()) > 128:
                raise ValueError('A batch supports at most 128 requested positions')
            completed = set()
            try:
                for result in results:
                    self._write(result['request'], deadline)
                while pending:
                    remaining = deadline - time.monotonic()
                    if remaining <= 0:
                        raise TimeoutError('KataGo analysis batch timed out')
                    try:
                        message = self._messages.get(timeout=remaining)
                    except queue.Empty:
                        raise TimeoutError('KataGo analysis batch timed out') from None
                    if isinstance(message, Exception):
                        raise message
                    wire_id = message.get('id')
                    if isinstance(wire_id, str) and wire_id in completed:
                        raise ProtocolError('Duplicate final response for a completed request')
                    if not isinstance(wire_id, str) or wire_id not in pending:
                        continue  # Cancellation acknowledgements or a finished older batch.
                    result, turns = pending[wire_id]
                    if 'error' in message:
                        result['error'] = message
                        del pending[wire_id]
                        completed.add(wire_id)
                    elif 'warning' in message:
                        result['warnings'].append(message)
                    else:
                        turn = message.get('turnNumber')
                        if type(turn) is not int or turn not in turns:
                            raise ProtocolError('Unexpected or duplicate final turn')
                        if 'rootInfo' not in message and not message.get('noResults'):
                            raise ProtocolError('Analysis response has no rootInfo')
                        result['responses'].append(message)
                        turns.remove(turn)
                        if not turns:
                            del pending[wire_id]
                            completed.add(wire_id)
                for result in results:
                    result['responses'].sort(key=lambda x: x['turnNumber'])
                return results
            except (TimeoutError, ProtocolError):
                self._terminate(list(pending))
                raise
        finally:
            self._lock.release()

    def query(self, request, timeout=30):
        return self.query_many([request], timeout)[0]

    def close(self):
        with self._lock:
            if self._closed:
                return
            self._closed = True
            try:
                self.process.stdin.close()
            except (OSError, ValueError):
                pass
            try:
                self.process.wait(timeout=3)
            except subprocess.TimeoutExpired:
                self.process.terminate()
                try:
                    self.process.wait(timeout=2)
                except subprocess.TimeoutExpired:
                    self.process.kill(); self.process.wait(timeout=2)
            self._stdout_thread.join(timeout=1)
            self._stderr_thread.join(timeout=1)
            self.process.stdout.close(); self.process.stderr.close()

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()
