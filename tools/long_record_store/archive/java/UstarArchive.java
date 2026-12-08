package org.gorecord.longstore.archive;

import java.io.ByteArrayInputStream;
import java.io.Closeable;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.channels.Channels;
import java.nio.channels.FileChannel;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.file.attribute.BasicFileAttributes;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Strict, uncompressed POSIX ustar regular files. No Android or third-party APIs. */
public final class UstarArchive {
    public static final int BLOCK_BYTES = 512;
    public static final int COPY_BUFFER_BYTES = 64 * 1024;
    public static final long MAX_MEMBER_BYTES = 8589934591L; // Eleven octal digits.
    private static final byte[] ZERO_BLOCK = new byte[BLOCK_BYTES];
    private UstarArchive() {}

    /** Archive bytes include headers, member padding, end blocks, and extra zero blocks. */
    public static final class Limits {
        public final long maxArchiveBytes;
        public final int maxMembers;
        public final long maxMemberBytes;
        public Limits(long maxArchiveBytes, int maxMembers, long maxMemberBytes) {
            if (maxArchiveBytes < 0 || maxMembers < 0 || maxMemberBytes < 0)
                throw new IllegalArgumentException("Limits must be nonnegative");
            this.maxArchiveBytes = maxArchiveBytes;
            this.maxMembers = maxMembers;
            this.maxMemberBytes = Math.min(maxMemberBytes, MAX_MEMBER_BYTES);
        }
        public Limits(long maxArchiveBytes, int maxMembers) {
            this(maxArchiveBytes, maxMembers, MAX_MEMBER_BYTES);
        }
    }

    public static final class Entry {
        public final String name;
        public final long size;
        public final long dataOffset;
        private Entry(String name, long size, long dataOffset) {
            this.name = name; this.size = size; this.dataOffset = dataOffset;
        }
    }

    public static final class Result {
        public final long archiveBytes;
        public final long payloadBytes;
        public final int memberCount;
        private Result(long archiveBytes, long payloadBytes, int memberCount) {
            this.archiveBytes = archiveBytes; this.payloadBytes = payloadBytes;
            this.memberCount = memberCount;
        }
    }

    /** Trusted sources must remain unchanged for the duration of writeNew(). */
    public abstract static class Source {
        public final String name;
        public final long size;
        protected Source(String name, long size) throws IOException {
            validateName(name);
            if (size < 0 || size > MAX_MEMBER_BYTES) throw bad("Member size outside USTAR range");
            this.name = name; this.size = size;
        }
        /** A fresh stream containing exactly size bytes; owned and closed by the writer. */
        public abstract InputStream open() throws IOException;

        /** Makes an immutable byte snapshot. Use file() for large contents. */
        public static Source bytes(String name, byte[] contents) throws IOException {
            if (contents == null) throw new NullPointerException("contents");
            final byte[] snapshot = contents.clone();
            return new Source(name, snapshot.length) {
                @Override public InputStream open() { return new ByteArrayInputStream(snapshot); }
            };
        }
        /** No file contents are loaded by this factory. Symbolic links are rejected. */
        public static Source file(String name, File file) throws IOException {
            if (file == null) throw new NullPointerException("file");
            final Path path = file.toPath().toAbsolutePath().normalize();
            final BasicFileAttributes saved = regularAttributes(path);
            return new Source(name, saved.size()) {
                @Override public InputStream open() throws IOException {
                    BasicFileAttributes now = regularAttributes(path);
                    if (now.size() != saved.size() || !now.lastModifiedTime().equals(saved.lastModifiedTime()) ||
                        (saved.fileKey() != null && !saved.fileKey().equals(now.fileKey())))
                        throw bad("Source file changed before reading: " + name);
                    final FileChannel channel = FileChannel.open(path, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS);
                    try {
                        if (channel.size() != size) throw bad("Source file size changed: " + name);
                    } catch (IOException e) { channel.close(); throw e; }
                    return Channels.newInputStream(channel);
                }
            };
        }
    }

    /** Opens and validates the complete container before exposing any entries. */
    public static Reader open(File archive, Limits limits) throws IOException {
        if (archive == null || limits == null) throw new NullPointerException();
        Path path = archive.toPath().toAbsolutePath().normalize();
        regularAttributes(path);
        FileChannel channel = FileChannel.open(path, StandardOpenOption.READ, LinkOption.NOFOLLOW_LINKS);
        try { return new Reader(channel, limits); }
        catch (IOException | RuntimeException | Error e) {
            try { channel.close(); } catch (IOException close) { e.addSuppressed(close); }
            throw e;
        }
    }

    public static final class Reader implements Closeable {
        private final FileChannel input;
        private final List<Entry> entries;
        private final Map<String, Entry> byName;
        public final Result result;
        private boolean closed;
        private Reader(FileChannel input, Limits limits) throws IOException {
            this.input = input;
            long length = input.size();
            if (length > limits.maxArchiveBytes) throw bad("Archive byte limit exceeded");
            if (length < 2L * BLOCK_BYTES || length % BLOCK_BYTES != 0)
                throw bad("Archive must contain complete blocks and two end blocks");
            List<Entry> found = new ArrayList<Entry>();
            Map<String, Entry> names = new LinkedHashMap<String, Entry>();
            byte[] header = new byte[BLOCK_BYTES];
            byte[] scratch = new byte[COPY_BUFFER_BYTES];
            long offset = 0, payload = 0;
            boolean ended = false;
            while (offset < length) {
                readAt(input, header, 0, BLOCK_BYTES, offset);
                if (allZero(header, 0, BLOCK_BYTES)) {
                    long second = add(offset, BLOCK_BYTES);
                    if (add(second, BLOCK_BYTES) > length) throw bad("Missing second zero end block");
                    readAt(input, header, 0, BLOCK_BYTES, second);
                    if (!allZero(header, 0, BLOCK_BYTES)) throw bad("Missing second zero end block");
                    long tail = add(second, BLOCK_BYTES);
                    while (tail < length) {
                        int amount = (int)Math.min((long)scratch.length, length - tail);
                        readAt(input, scratch, 0, amount, tail);
                        if (!allZero(scratch, 0, amount)) throw bad("Nonzero data after end marker");
                        tail = add(tail, amount);
                    }
                    ended = true; break;
                }
                if (found.size() >= limits.maxMembers) throw bad("Member count limit exceeded");
                Parsed parsed = parseHeader(header);
                if (names.containsKey(parsed.name)) throw bad("Duplicate member name: " + parsed.name);
                if (parsed.size > limits.maxMemberBytes) throw bad("Member byte limit exceeded: " + parsed.name);
                long data = add(offset, BLOCK_BYTES), end = add(data, parsed.size);
                long next = add(end, padding(parsed.size));
                if (next > length) throw bad("Truncated member: " + parsed.name);
                int pad = (int)padding(parsed.size);
                if (pad > 0) {
                    readAt(input, scratch, 0, pad, end);
                    if (!allZero(scratch, 0, pad)) throw bad("Nonzero member padding: " + parsed.name);
                }
                Entry entry = new Entry(parsed.name, parsed.size, data);
                found.add(entry); names.put(entry.name, entry);
                payload = add(payload, parsed.size); offset = next;
            }
            if (!ended) throw bad("Missing two zero end blocks");
            if (input.size() != length) throw bad("Archive size changed during indexing");
            this.entries = Collections.unmodifiableList(found);
            this.byName = Collections.unmodifiableMap(names);
            this.result = new Result(length, payload, found.size());
        }
        public List<Entry> entries() { return entries; }
        public Entry entry(String name) throws IOException {
            Entry entry = byName.get(name);
            if (entry == null) throw bad("Member not found: " + name);
            return entry;
        }
        /** Only for small metadata. Never allocates more than the caller's byte bound. */
        public synchronized byte[] readSmall(String name, int maxBytes) throws IOException {
            if (maxBytes < 0) throw new IllegalArgumentException("Negative small-read limit");
            checkOpen(); Entry entry = entry(name);
            if (entry.size > maxBytes) throw bad("Small-read limit exceeded: " + name);
            byte[] result = new byte[(int)entry.size];
            long position = entry.dataOffset; int copied = 0;
            while (copied < result.length) {
                int amount = Math.min(COPY_BUFFER_BYTES, result.length - copied);
                readAt(input, result, copied, amount, position);
                copied += amount; position = add(position, amount);
            }
            checkOpen(); return result;
        }
        /** Target's parent must already exist inside caller-owned private staging. */
        public synchronized void copyToNewFile(String name, File target) throws IOException {
            copyToNewFile(entry(name), target);
        }
        public synchronized void copyToNewFile(Entry entry, File target) throws IOException {
            checkOpen();
            if (entry == null || byName.get(entry.name) != entry) throw bad("Entry belongs to another reader");
            Path path = newTarget(target);
            boolean created = false;
            try {
                try (FileChannel output = createNew(path)) {
                    created = true;
                    byte[] buffer = new byte[COPY_BUFFER_BYTES];
                    long remaining = entry.size, offset = entry.dataOffset;
                    while (remaining > 0) {
                        int amount = (int)Math.min((long)buffer.length, remaining);
                        readAt(input, buffer, 0, amount, offset);
                        writeAll(output, buffer, amount);
                        offset = add(offset, amount); remaining -= amount;
                    }
                    checkOpen(); output.force(true);
                }
            } catch (IOException | RuntimeException | Error failure) {
                if (created) clean(path, failure);
                throw failure;
            }
        }
        private void checkOpen() throws IOException {
            if (closed || !input.isOpen()) throw bad("Reader is closed");
            if (input.size() != result.archiveBytes) throw bad("Archive size changed after indexing");
        }
        @Override public synchronized void close() throws IOException { closed = true; input.close(); }
    }

    /** Preflights limits/names, then creates a new output. Never truncates an existing path. */
    public static Result writeNew(File target, List<? extends Source> sources, Limits limits) throws IOException {
        if (sources == null || limits == null) throw new NullPointerException();
        if (sources.size() > limits.maxMembers) throw bad("Member count limit exceeded");
        List<Source> plan = new ArrayList<Source>();
        Set<String> names = new HashSet<String>();
        long archiveBytes = 2L * BLOCK_BYTES, payload = 0;
        for (Source source : sources) {
            if (source == null) throw bad("Null archive source");
            validateName(source.name);
            if (!names.add(source.name)) throw bad("Duplicate member name: " + source.name);
            if (source.size < 0 || source.size > MAX_MEMBER_BYTES || source.size > limits.maxMemberBytes)
                throw bad("Member byte limit exceeded: " + source.name);
            archiveBytes = add(archiveBytes, BLOCK_BYTES);
            archiveBytes = add(archiveBytes, padded(source.size));
            if (archiveBytes > limits.maxArchiveBytes) throw bad("Archive byte limit exceeded");
            payload = add(payload, source.size); plan.add(source);
            if (plan.size() > limits.maxMembers) throw bad("Member count limit exceeded");
        }
        if (archiveBytes > limits.maxArchiveBytes) throw bad("Archive byte limit exceeded");
        Path path = newTarget(target);
        boolean created = false;
        try {
            try (FileChannel output = createNew(path)) {
                created = true;
                OutputStream stream = Channels.newOutputStream(output);
                byte[] buffer = new byte[COPY_BUFFER_BYTES];
                for (Source source : plan) {
                    stream.write(header(source.name, source.size));
                    try (InputStream input = source.open()) {
                        long remaining = source.size;
                        while (remaining > 0) {
                            int amount = (int)Math.min((long)buffer.length, remaining);
                            int count = input.read(buffer, 0, amount);
                            if (count < 0) throw bad("Source ended early: " + source.name);
                            if (count == 0) throw bad("Source made no progress: " + source.name);
                            stream.write(buffer, 0, count); remaining -= count;
                        }
                        if (input.read() != -1) throw bad("Source exceeds declared size: " + source.name);
                    }
                    int pad = (int)padding(source.size);
                    if (pad > 0) stream.write(ZERO_BLOCK, 0, pad);
                }
                stream.write(ZERO_BLOCK); stream.write(ZERO_BLOCK);
                if (output.position() != archiveBytes) throw bad("Archive output length differs");
                output.force(true);
            }
            return new Result(archiveBytes, payload, plan.size());
        } catch (IOException | RuntimeException | Error failure) {
            if (created) clean(path, failure);
            throw failure;
        }
    }

    private static final class Parsed {
        final String name; final long size;
        Parsed(String name, long size) { this.name = name; this.size = size; }
    }
    private static Parsed parseHeader(byte[] header) throws IOException {
        for (byte value : header) if ((value & 255) > 127) throw bad("Non-ASCII USTAR header");
        if (header[257]!='u' || header[258]!='s' || header[259]!='t' || header[260]!='a' ||
            header[261]!='r' || header[262]!=0 || header[263]!='0' || header[264]!='0')
            throw bad("Expected ustar NUL magic and 00 version");
        if (header[156] != '0' && header[156] != 0) throw bad("Only regular files are supported");
        if (!allZero(header,157,100)) throw bad("Regular member has a link name");
        if (!allZero(header,345,155)) throw bad("USTAR prefix must be empty");
        if (!allZero(header,500,12)) throw bad("Nonzero reserved header padding");
        long stored = octal(header,148,8,false);
        long checksum = checksum(header);
        if (stored != checksum) throw bad("Header checksum differs");
        octal(header,100,8,false); octal(header,108,8,false); octal(header,116,8,false);
        long size = octal(header,124,12,false);
        octal(header,136,12,false); octal(header,329,8,true); octal(header,337,8,true);
        if (size > MAX_MEMBER_BYTES) throw bad("Member size outside USTAR range");
        String name = asciiString(header,0,100);
        asciiString(header,265,32); asciiString(header,297,32);
        validateName(name);
        return new Parsed(name,size);
    }
    private static String asciiString(byte[] bytes, int offset, int width) throws IOException {
        int end = offset;
        while (end < offset+width && bytes[end] != 0) end++;
        for (int i=end;i<offset+width;i++) if (bytes[i]!=0) throw bad("Nonzero data after string terminator");
        char[] chars = new char[end-offset];
        for (int i=0;i<chars.length;i++) {
            int value = bytes[offset+i] & 255;
            if (value < 32 || value > 126) throw bad("Invalid ASCII header string");
            chars[i] = (char)value;
        }
        return new String(chars);
    }
    static void validateName(String name) throws IOException {
        if (name == null || name.length() == 0 || name.length() > 100) throw bad("Member name must contain 1 to 100 ASCII bytes");
        String[] parts = name.split("/", -1);
        for (String part : parts) {
            if (part.length()==0 || part.equals(".") || part.equals("..")) throw bad("Unsafe member path: " + name);
            for (int i=0;i<part.length();i++) {
                char c=part.charAt(i);
                if (!((c>='A'&&c<='Z')||(c>='a'&&c<='z')||(c>='0'&&c<='9')||c=='.'||c=='_'||c=='-'))
                    throw bad("Unsupported member path character");
            }
        }
    }
    private static long octal(byte[] bytes, int offset, int width, boolean emptyIsZero) throws IOException {
        int end=offset+width, i=offset;
        while (i<end && bytes[i]==' ') i++;
        long value=0; int digits=0;
        while (i<end && bytes[i]>='0' && bytes[i]<='7') {
            int digit=bytes[i++]-'0';
            if (value > (Long.MAX_VALUE-digit)/8) throw bad("Octal integer overflow");
            value=value*8+digit; digits++;
        }
        if (digits==0 && !emptyIsZero) throw bad("Missing octal digits");
        if (i==end && digits>0) throw bad("Unterminated octal number");
        for (;i<end;i++) if (bytes[i]!=0 && bytes[i]!=' ') throw bad("Malformed octal number");
        return value;
    }
    static long add(long a, long b) throws IOException {
        if (a<0 || b<0 || a>Long.MAX_VALUE-b) throw bad("64-bit size or offset overflow");
        return a+b;
    }
    static long padding(long size) throws IOException {
        if (size<0 || size>MAX_MEMBER_BYTES) throw bad("Member size outside USTAR range");
        return (BLOCK_BYTES-size%BLOCK_BYTES)%BLOCK_BYTES;
    }
    static long padded(long size) throws IOException { return add(size,padding(size)); }
    private static long checksum(byte[] header) {
        long sum=0;
        for (int i=0;i<header.length;i++) sum += i>=148&&i<156 ? 32 : header[i]&255;
        return sum;
    }
    private static boolean allZero(byte[] bytes, int offset, int length) {
        for (int i=offset;i<offset+length;i++) if (bytes[i]!=0) return false;
        return true;
    }
    private static byte[] header(String name, long size) throws IOException {
        byte[] header = new byte[BLOCK_BYTES];
        for (int i=0;i<name.length();i++) header[i]=(byte)name.charAt(i);
        putOctal(header,100,8,0600); putOctal(header,108,8,0); putOctal(header,116,8,0);
        putOctal(header,124,12,size); putOctal(header,136,12,0);
        header[156]='0'; header[257]='u'; header[258]='s'; header[259]='t'; header[260]='a'; header[261]='r';
        header[263]='0'; header[264]='0';
        putOctal(header,329,8,0); putOctal(header,337,8,0);
        String sum=Long.toOctalString(checksum(header));
        Arrays.fill(header,148,154,(byte)'0');
        int start=154-sum.length();
        for (int i=0;i<sum.length();i++) header[start+i]=(byte)sum.charAt(i);
        header[154]=0; header[155]=' ';
        return header;
    }
    private static void putOctal(byte[] header,int offset,int width,long value) throws IOException {
        if (value<0) throw bad("Negative octal value");
        String digits=Long.toOctalString(value);
        if (digits.length()>width-1) throw bad("Octal field overflow");
        Arrays.fill(header,offset,offset+width-1,(byte)'0');
        for (int i=0;i<digits.length();i++) header[offset+width-1-digits.length()+i]=(byte)digits.charAt(i);
        header[offset+width-1]=0;
    }
    private static BasicFileAttributes regularAttributes(Path path) throws IOException {
        BasicFileAttributes attributes=Files.readAttributes(path,BasicFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
        if (!attributes.isRegularFile() || attributes.isSymbolicLink()) throw bad("Source must be a regular non-link file");
        return attributes;
    }
    private static Path newTarget(File target) throws IOException {
        if (target==null) throw new NullPointerException("target");
        Path path=target.toPath().toAbsolutePath().normalize(), parent=path.getParent();
        if (parent==null) throw bad("Target needs an existing parent directory");
        Path cursor=parent.getRoot();
        for (Path component:parent) {
            cursor=cursor.resolve(component);
            BasicFileAttributes a=Files.readAttributes(cursor,BasicFileAttributes.class,LinkOption.NOFOLLOW_LINKS);
            if (!a.isDirectory() || a.isSymbolicLink()) throw bad("Target parent must contain only real directories");
        }
        return path;
    }
    private static FileChannel createNew(Path path) throws IOException {
        return FileChannel.open(path,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE,LinkOption.NOFOLLOW_LINKS);
    }
    private static void clean(Path path,Throwable failure) {
        try { Files.deleteIfExists(path); }
        catch (IOException cleanup) { failure.addSuppressed(cleanup); }
    }
    private static void readAt(FileChannel input,byte[] bytes,int offset,int amount,long position) throws IOException {
        int copied=0;
        while (copied<amount) {
            int count=input.read(ByteBuffer.wrap(bytes,offset+copied,Math.min(COPY_BUFFER_BYTES,amount-copied)),position);
            if (count<0) throw bad("Truncated archive");
            if (count==0) throw bad("Archive read made no progress");
            copied+=count; position=add(position,count);
        }
    }
    private static void writeAll(FileChannel output,byte[] bytes,int amount) throws IOException {
        ByteBuffer buffer=ByteBuffer.wrap(bytes,0,amount);
        while (buffer.hasRemaining()) if (output.write(buffer)<=0) throw bad("Output write made no progress");
    }
    private static IOException bad(String message) { return new IOException("USTAR: "+message); }
}
