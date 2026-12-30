// Serve camera frames from an ESP32 over Wi-Fi or Bluetooth using the configured camera pins.
#include "esp_gatt_common_api.h"
#include "esp_camera.h"
#include "img_converters.h"
#include <BLEDevice.h>
#include <BLE2902.h>
#include "mbedtls/gcm.h"


#include "pair.h"
#include "esp_camera.h"
#include "img_converters.h"
#include <WiFi.h>
#include "esp_bt.h"
#include "esp32-hal-bt.h"
#include <WebServer.h>

#include "SceneMetrics.h"
#include "esp_system.h"
SceneMetrics metrics;
char scores[150]="";
bool experimental=false;
RTC_NOINIT_ATTR uint32_t nextBoot;
uint8_t quality=86;
struct Sink { uint8_t* buf; size_t used,limit; bool bad; };
// Copy chunk. Uses memcpy.
size_t copyChunk(void* arg,size_t pos,const void* data,size_t size){
  Sink& s=*static_cast<Sink*>(arg);
  if(!size)return 0;
  if(!data||s.bad||pos!=s.used||size>s.limit-s.used){s.bad=true;return 0;}
  memcpy(s.buf+s.used,data,size);s.used+=size;return size;
}
WebServer server(80);
bool cameraReady = false;
const char* apName = "GoRecord-Camera";
#include "local_config.h"

// Calls from * freshFrame: esp_camera_fb_get, esp_camera_fb_return.
camera_fb_t* freshFrame() {
  // Single-buffer mode can leave a frame queued before the request.
  camera_fb_t* queued = esp_camera_fb_get();
  if (!queued) return nullptr;
  esp_camera_fb_return(queued);
  return esp_camera_fb_get();
}

// Pack RGB565 to one luma byte per pixel in the already owned buffer.
// Handle luma in CameraDual.
void luma(uint8_t* p,size_t pixels){
 for(size_t i=0;i<pixels;i++){
  uint8_t a=p[i*2],b=p[i*2+1];
  unsigned r=a>>3,g=((a&7)<<3)|(b>>5),blue=b&31;
  p[i]=(77*((r<<3)|(r>>2))+150*((g<<2)|(g>>4))+29*((blue<<3)|(blue>>2))+128)>>8;
 }
}
// Calls from encode: micros, measure, psramFound.
bool encode(camera_fb_t* frame, uint8_t** jpeg, size_t* length,bool mono=true) {
  if(frame->format!=PIXFORMAT_RGB565)return false;
  uint32_t start=micros();
  if(!metrics.measure(frame->buf,frame->len,frame->width,frame->height,scores,sizeof(scores)))return false;
  uint32_t cost=micros()-start;
  size_t cap=frame->width==640?384*1024:112*1024;
  Sink s{(uint8_t*)(psramFound()?ps_malloc(cap):malloc(cap)),0,cap,false};
  if(!s.buf)return false;
  size_t pixels=frame->width*frame->height;
  if(frame->len!=pixels*2){free(s.buf);return false;}
  if(mono)luma(frame->buf,pixels);
  bool ok=mono?fmt2jpg_cb(frame->buf,pixels,frame->width,frame->height,PIXFORMAT_GRAYSCALE,quality,copyChunk,&s):frame2jpg_cb(frame,quality,copyChunk,&s);
  if(!ok||s.bad||s.used<4||s.buf[0]!=255||s.buf[1]!=216||s.buf[s.used-2]!=255||s.buf[s.used-1]!=217){
    free(s.buf);return false;
  }
  *jpeg=s.buf; *length=s.used;
  Serial.printf("SCENE %s q=%u us=%u total_us=%u bytes=%u\n",scores,quality,cost,micros()-start,(unsigned)s.used);
  return true;
}

// Boot-local sequence, shared by preview and capture. No image data logged.
static uint32_t sessionId, sequenceId;
// WebServer handlers run serially. Each Wi-Fi peer receives a capture at
// most once. Reuse its original timestamp, sequence and scene measurements.
static struct {
  uint8_t *bytes=nullptr;
  size_t size=0;
  uint32_t since=0, peers[4]={};
  unsigned count=0;
  bool mono=false;
  char meta[128]={},scene[sizeof(scores)]={};
} sharedShot;
// Calls from expireShot: millis, free.
static void expireShot(){
  if(sharedShot.bytes && millis()-sharedShot.since>450){
    free(sharedShot.bytes);sharedShot.bytes=nullptr;
  }
}
// Calls from traceFrame: uint32_t, snprintf, millis.
static void traceFrame(camera_fb_t* frame, bool mono, bool previewMode, uint32_t startMs) {
  char meta[128];
  uint32_t frameMs = uint32_t(frame->timestamp.tv_sec)*1000u + uint32_t(frame->timestamp.tv_usec)/1000u;
  snprintf(meta,sizeof(meta),"%08lx/%lu %s %s frame_ms=%lu wait_ms=%lu",
    (unsigned long)sessionId,(unsigned long)++sequenceId,previewMode?"preview":"capture",
    mono?"gray":"color",(unsigned long)frameMs,(unsigned long)(millis()-startMs));
  if(!previewMode)strlcpy(sharedShot.meta,meta,sizeof(sharedShot.meta));
  server.sendHeader("X-Go-Frame",meta);
  Serial.printf("FRAME %s\n",meta);
}

// Calls from capture: send, millis, arg.
void capture() {
  if (!cameraReady) {
    server.send(503, "text/plain", "Camera initialization failed; see serial log");
    return;
  }
  const unsigned long started = millis();
  const bool mono=server.arg("gray")!="0";
  const uint32_t peer=uint32_t(server.client().remoteIP());
  expireShot();
  if(sharedShot.bytes){
    bool unused=peer && sharedShot.mono==mono && sharedShot.count<4;
    for(unsigned i=0;i<sharedShot.count;i++)if(sharedShot.peers[i]==peer)unused=false;
    if(unused){
      sharedShot.peers[sharedShot.count++]=peer;
      server.sendHeader("X-Go-Frame",sharedShot.meta);
      server.sendHeader("X-Go-Scene",sharedShot.scene);
      server.sendHeader("Cache-Control","no-store");
      server.send_P(200,"image/jpeg",(const char*)sharedShot.bytes,sharedShot.size);
      return;
    }
    free(sharedShot.bytes);sharedShot.bytes=nullptr;
  }
  camera_fb_t* frame = freshFrame();
  if (!frame) {
    server.send(503, "text/plain", "Camera capture failed");
    return;
  }
  uint8_t* jpeg = nullptr;
  size_t length = 0;
  const uint32_t startedAtEncode=millis();
  traceFrame(frame,mono,false,started);
  if (!encode(frame, &jpeg, &length,mono)) {
    esp_camera_fb_return(frame);
    server.send(503, "text/plain", "JPEG encoding failed");
    return;
  }
  server.sendHeader("X-Go-Scene", scores);
  server.sendHeader("Cache-Control", "no-store");
  server.send_P(200, "image/jpeg", reinterpret_cast<const char*>(jpeg), length);
  if(peer && psramFound() && WiFi.softAPgetStationNum()>1){
    sharedShot.bytes=jpeg;sharedShot.size=length;sharedShot.since=startedAtEncode;
    sharedShot.peers[0]=peer;sharedShot.count=1;sharedShot.mono=mono;
    strlcpy(sharedShot.scene,scores,sizeof(sharedShot.scene));
  }else free(jpeg);
  Serial.printf("JPEG %ux%u, %u bytes, %lu ms\n",
                static_cast<unsigned>(frame->width), static_cast<unsigned>(frame->height),
                static_cast<unsigned>(length), millis() - started);
  esp_camera_fb_return(frame);
}

// Request-scoped preview. The camera itself stays in the recording mode.
// Calls from preview: psramFound, send, millis.
void preview() {
  static uint32_t last=0;
  if(!cameraReady || experimental || !psramFound()){
    server.send(503,"text/plain","Use capture");return;
  }
  uint32_t start=millis();
  camera_fb_t* f=last && start-last<400 ? esp_camera_fb_get() : freshFrame();
  if(!f){server.send(503,"text/plain","No frame");return;}
  bool valid=f->format==PIXFORMAT_RGB565 && f->width==320 && f->height==240 && f->len==153600;
  uint16_t* small=valid?(uint16_t*)ps_malloc(160*120*2):nullptr;
  if(small){
    for(unsigned y=0;y<120;y++)
      for(unsigned x=0;x<160;x++)memcpy(small+y*160+x,f->buf+4*(320*y+x),2);
  }
  if(small)traceFrame(f,server.arg("gray")!="0",true,start);
  esp_camera_fb_return(f);
  if(!small){server.send(503,"text/plain","Preview unavailable");return;}
  Sink sink{(uint8_t*)ps_malloc(49152),0,49152,false};
  bool mono=server.arg("gray")!="0";
  if(mono)luma((uint8_t*)small,160*120);
  bool ok=sink.buf && fmt2jpg_cb((uint8_t*)small,mono?19200:38400,160,120,mono?PIXFORMAT_GRAYSCALE:PIXFORMAT_RGB565,54,copyChunk,&sink);
  free(small);
  if(ok && !sink.bad && sink.used>=4 && sink.buf[0]==255 && sink.buf[1]==216 &&
     sink.buf[sink.used-2]==255 && sink.buf[sink.used-1]==217){
    server.sendHeader("Cache-Control","no-store");
    server.send_P(200,"image/jpeg",(const char*)sink.buf,sink.used);
    last=millis();
    Serial.printf("PREVIEW %u %u ms\n",(unsigned)sink.used,(unsigned)(last-start));
  }else server.send(503,"text/plain","Preview encoding failed");
  free(sink.buf);
}

BLEServer* srv;BLECharacteristic* stream;
// Bluedroid: one independent transfer per connection. Only the loop owns image buffers.
#include <atomic>
constexpr int LIMIT=3;
static_assert(CONFIG_BTDM_CTRL_BLE_MAX_CONN >= LIMIT);
struct Link {
 std::atomic<bool> congested{false};
 std::atomic<int> id{-1},request{0},ack{0},generation{0},mtu{23};
 uint8_t *bytes=nullptr,tag=0;
 int owner=0,chunk=0,seq=0;
 size_t pos=0,size=0;
 uint32_t since=0,last=0;
 // Calls from drop: free.
 void drop(){free(bytes);bytes=nullptr;}
};
Link links[LIMIT];
std::atomic<int> advState{0},configured{0};
esp_gatt_if_t serverIf=ESP_GATT_IF_NONE;
// Handle count links in CameraDual.
int countLinks(){int n=0;for(auto& l:links)n+=l.id>=0;return n;}
// Handle gap event in CameraDual.
void gapEvent(esp_gap_ble_cb_event_t event,esp_ble_gap_cb_param_t* p){
 if(event==ESP_GAP_BLE_ADV_DATA_RAW_SET_COMPLETE_EVT && p->adv_data_raw_cmpl.status==0)configured|=1;
 if(event==ESP_GAP_BLE_SCAN_RSP_DATA_RAW_SET_COMPLETE_EVT && p->scan_rsp_data_raw_cmpl.status==0)configured|=2;
 if(event==ESP_GAP_BLE_ADV_START_COMPLETE_EVT)advState=p->adv_start_cmpl.status==0?2:0;
 if(event==ESP_GAP_BLE_ADV_STOP_COMPLETE_EVT)advState=0;
}
// Calls from advertise: millis, countLinks, esp_ble_gap_stop_advertising.
void advertise(){
 static uint32_t last=0;
 static bool full=false;
 if(configured!=3 || millis()-last<150)return;
 bool busy=countLinks()>=LIMIT;
 if(advState==2 && full!=busy){
   last=millis();advState=3;
   if(esp_ble_gap_stop_advertising()!=ESP_OK)advState=0;
 }else if(advState==0){
   last=millis();full=busy;
   static esp_ble_adv_params_t a{};
   a.adv_int_min=160;a.adv_int_max=240;
   a.adv_type=busy?ADV_TYPE_SCAN_IND:ADV_TYPE_IND;
   a.own_addr_type=BLE_ADDR_TYPE_PUBLIC;a.channel_map=ADV_CHNL_ALL;
   a.adv_filter_policy=ADV_FILTER_ALLOW_SCAN_ANY_CON_ANY;
   advState=1;
   if(esp_ble_gap_start_advertising(&a)!=ESP_OK)advState=0;
 }
}
// Calls from gattEvent: esp_ble_gap_set_pkt_data_len, memcpy, esp_ble_gap_update_conn_params.
void gattEvent(esp_gatts_cb_event_t event,esp_gatt_if_t iface,esp_ble_gatts_cb_param_t* p){
 if(event==ESP_GATTS_CONNECT_EVT){
  serverIf=iface;
  esp_ble_gap_set_pkt_data_len(p->connect.remote_bda,251);
  esp_ble_conn_update_params_t params{};
  memcpy(params.bda,p->connect.remote_bda,6);
  params.min_int=12;params.max_int=24;params.latency=0;params.timeout=400;
  esp_ble_gap_update_conn_params(&params);
  for(auto& l:links)if(l.id<0){
   l.congested=false;l.request=0;l.ack=0;l.mtu=23;++l.generation;l.id=p->connect.conn_id;break;
  }
  advState=0;
 }
 if(event==ESP_GATTS_DISCONNECT_EVT)for(auto& l:links)if(l.id==p->disconnect.conn_id){
  l.id=-1;++l.generation;l.request=0;
 }
 if(event==ESP_GATTS_CONGEST_EVT)for(auto& l:links)if(l.id==p->congest.conn_id)l.congested=p->congest.congested;
 if(event==ESP_GATTS_MTU_EVT)for(auto& l:links)if(l.id==p->mtu.conn_id)l.mtu=p->mtu.mtu;
}
class Command:public BLECharacteristicCallbacks{
 // Calls from onWrite: constrain.
 void onWrite(BLECharacteristic*,esp_ble_gatts_cb_param_t* p) override {
  auto& w=p->write;
  if(w.is_prep || w.offset)return;
  for(auto& l:links)if(l.id==w.conn_id){
   if(w.len==2 && w.value[0]=='G')l.request=constrain(int(w.value[1]),16,176);
   if(w.len==4 && w.value[0]=='A')l.ack=(int(w.value[1])<<16)|(int(w.value[3])<<8)|w.value[2];
  }
 }
};
// Calls from pump: millis, drop, load.
void pump(){
 for(auto& l:links){
  if(!l.bytes)continue;
  int id=l.id;uint32_t now=millis();
  if(id<0 || l.owner!=l.generation || l.request || now-l.since>6200){l.drop();continue;}
  // Leave room for the next 8-packet confirmation in flight.
  if(now-l.last<2)continue;
  int ack=l.ack.load();
  int received=(ack>>16)==l.tag?(ack&65535):0;
  if(l.seq-received>=16){
    if(now-l.last>1100)l.drop();
    continue;
  }
  if(l.congested || esp_ble_get_cur_sendable_packets_num(id)<=0)continue;
  uint8_t packet[180]={l.tag,uint8_t(l.seq),uint8_t(l.seq>>8),0};
  size_t n=min(size_t(l.chunk),l.size-l.pos);
  packet[3]=(l.pos+n==l.size);
  memcpy(packet+4,l.bytes+l.pos,n);
  l.last=now;
  if(esp_ble_gatts_send_indicate(serverIf,id,stream->getHandle(),n+4,packet,false)!=ESP_OK)continue;
  ++l.seq;l.pos+=n;
  if(l.pos==l.size){
    Serial.printf("TX id=%d bytes=%u ms=%u\n",id,unsigned(l.size),now-l.since);l.drop();
  }
 }
}
// Calls from serveBLE: advertise, pump, exchange.
void serveBLE(){
 advertise();pump();
 bool usb=false;
 int want[LIMIT]={},gen[LIMIT]={};bool any=false;
 if(!usb)for(int i=0;i<LIMIT;i++){
   auto& l=links[i];gen[i]=l.generation;
   if(l.id>=0 && (want[i]=l.request.exchange(0)))any=true;
 }
 if(!usb&&!any){delay(1);return;}
 auto f=cameraReady?freshFrame():nullptr;if(!f)return;
 uint8_t* jpg=nullptr;size_t len=0;
 bool ok=encode(f,&jpg,&len,usb);esp_camera_fb_return(f);if(!ok)return;
 if(usb){Serial.printf("GORECORD_JPEG %u\n",(unsigned)len);Serial.write(jpg,len);free(jpg);return;}
 uint8_t *out=(uint8_t*)ps_malloc(len+28);if(!out){free(jpg);return;}
 esp_fill_random(out,12);
 mbedtls_gcm_context ctx;mbedtls_gcm_init(&ctx);
 int rc=mbedtls_gcm_setkey(&ctx,MBEDTLS_CIPHER_ID_AES,secret,256);
 if(!rc)rc=mbedtls_gcm_crypt_and_tag(&ctx,MBEDTLS_GCM_ENCRYPT,len,out,12,nullptr,0,jpg,out+12,16,out+12+len);
 mbedtls_gcm_free(&ctx);free(jpg);
 if(!rc)for(int i=0;i<LIMIT;i++){
   auto& l=links[i];
   if(!want[i] || gen[i]!=l.generation || l.id<0)continue;
   l.drop();
   l.bytes=(uint8_t*)ps_malloc(len+28);if(!l.bytes)continue;
   memcpy(l.bytes,out,len+28);
   l.size=len+28;l.owner=gen[i];l.pos=0;l.seq=0;l.ack=0;++l.tag;
   l.chunk=min(want[i],max(16,int(l.mtu)-7));l.since=millis();l.last=0;
 }
 free(out);
}
// Initialize the camera board and communication services.
void setup() {
  Serial.begin(115200);
  Serial.println("GoRecord camera boot");
  esp_bt_controller_mem_release(ESP_BT_MODE_CLASSIC_BT);
  if(psramFound())heap_caps_malloc_extmem_enable(512);
  camera_config_t config{};
  config.ledc_channel = LEDC_CHANNEL_0;
  config.ledc_timer = LEDC_TIMER_0;
  config.pin_pwdn = -1;
  config.pin_reset = -1;
  config.pin_xclk = 21;
  config.pin_sccb_sda = 26;
  config.pin_sccb_scl = 27;
  config.pin_d7 = 35;
  config.pin_d6 = 34;
  config.pin_d5 = 39;
  config.pin_d4 = 36;
  config.pin_d3 = 19;
  config.pin_d2 = 18;
  config.pin_d1 = 5;
  config.pin_d0 = 4;
  config.pin_vsync = 25;
  config.pin_href = 23;
  config.pin_pclk = 22;
  config.xclk_freq_hz = 20000000;
  config.pixel_format = PIXFORMAT_RGB565;
  experimental=esp_reset_reason()==ESP_RST_SW && nextBoot==0x47525647 && psramFound();
  nextBoot=0;
  config.frame_size = experimental?FRAMESIZE_VGA:FRAMESIZE_QVGA;
  config.jpeg_quality = 12;
  config.fb_count = 1;
  config.fb_location = psramFound() ? CAMERA_FB_IN_PSRAM : CAMERA_FB_IN_DRAM;
  config.grab_mode = CAMERA_GRAB_WHEN_EMPTY;

  Serial.printf("PSRAM %s, free heap %u bytes, frame %s\n",
                psramFound() ? "yes" : "no", static_cast<unsigned>(ESP.getFreeHeap()),
                config.frame_size == FRAMESIZE_VGA ? "VGA" : "QVGA");
  delay(250);
  for (int attempt = 1; attempt <= 3; ++attempt) {
    esp_err_t result = esp_camera_init(&config);
    if (result == ESP_OK) {
      sensor_t* sensor = esp_camera_sensor_get();
      if (sensor) {
        cameraReady = true;
        Serial.printf("Camera ready, sensor PID 0x%x\n", sensor->id.PID);
      }
      break;
    }
    Serial.printf("Camera init attempt %d failed: 0x%x\n", attempt,
                  static_cast<unsigned>(result));
    if (attempt < 3) delay(400);
  }
  bool started=btStartMode(BT_MODE_BLE);
  WiFi.mode(WIFI_AP);
  if (!WiFi.softAP(apName, apPassword)) {
    Serial.println("Wi-Fi access point failed");
    return;
  }
  server.on("/", HTTP_GET, []() {
    server.send(200, "text/html", "<h1>GoRecord Camera</h1><p><a href='/capture'>Take a photo</a></p>");
  });
  server.on("/preview", HTTP_GET, preview);
  server.on("/capture", HTTP_GET, capture);
  sessionId=esp_random();
  Serial.printf("TRACE v1 session=%08lx\n",(unsigned long)sessionId);
  server.begin();
  if(!started||!BLEDevice::init("GoRecord-BLE")){Serial.println("BLE init failed");return;}
  BLEDevice::setMTU(247);
  BLEDevice::setCustomGattsHandler(gattEvent);BLEDevice::setCustomGapHandler(gapEvent);
  srv=BLEDevice::createServer();if(!srv)return;srv->advertiseOnDisconnect(false);
  auto svc=srv->createService("8d835150-24ac-441a-a95c-8ec112343001");
  if(!svc)return;
  auto cmd=svc->createCharacteristic("8d835150-24ac-441a-a95c-8ec112343002",BLECharacteristic::PROPERTY_WRITE|BLECharacteristic::PROPERTY_WRITE_NR);
  if(!cmd)return;
  cmd->setCallbacks(new Command());
  stream=svc->createCharacteristic("8d835150-24ac-441a-a95c-8ec112343003",BLECharacteristic::PROPERTY_NOTIFY);
  if(!stream)return;
  stream->addDescriptor(new BLE2902());
  svc->start();
  static uint8_t ad[]={2,1,6,17,7,1,48,52,18,193,142,92,169,26,68,172,36,80,81,131,141};
  static uint8_t name[]={13,9,'G','o','R','e','c','o','r','d','-','B','L','E'};
  esp_ble_gap_config_adv_data_raw(ad,sizeof(ad));
  esp_ble_gap_config_scan_rsp_data_raw(name,sizeof(name));

  Serial.printf("First frame: http://%s/capture\n", WiFi.softAPIP().toString().c_str());
}

// Handle the next cycle of camera service work.
void loop() {
  expireShot();
  static uint32_t lastHeartbeat=0;
  if(millis()-lastHeartbeat>=5000){
    lastHeartbeat=millis();
    Serial.printf("HEALTH v1 clients=%u uptime=%lu ready=%d frames=%lu heap=%u\n",
      WiFi.softAPgetStationNum(),millis(),cameraReady,(unsigned long)sequenceId,ESP.getFreeHeap());
  }
  int command=Serial.read();
  if(command=='S')Serial.printf("BLE adv=%d links=%d heap=%u\n",int(advState),countLinks(),ESP.getFreeHeap());
  if(command=='B' && cameraReady){
    camera_fb_t* f=freshFrame();
    if(f){
      for(int k=0;k<2;k++){
        uint8_t* out=nullptr;size_t len=0;
        uint32_t start=micros();
        if(encode(f,&out,&len,k==1)){
          Serial.printf("PAIR %d %u %u\n",k,(unsigned)len,(unsigned)(micros()-start));
          Serial.write(out,len);free(out);
        }else Serial.println("ENCODE_FAIL");
      }
      esp_camera_fb_return(f);
    }
  }
  if(command=='V' && !experimental && psramFound()){nextBoot=0x47525647;ESP.restart();}
  if(experimental && (millis()>90000 || command=='Q' || !cameraReady))ESP.restart();
  if(command=='S')Serial.printf("AP clients=%u uptime=%lu heap=%u psram=%u vga=%d ready=%d\n",WiFi.softAPgetStationNum(),millis(),ESP.getFreeHeap(),ESP.getFreePsram(),experimental,cameraReady);
  if(command=='8')quality=80;
  if(command=='9')quality=90;
  if(command=='D')quality=86;
  if ((command=='?' || command=='T') && cameraReady) {
    camera_fb_t* frame = freshFrame();
    if (frame) {
      uint8_t* jpeg = nullptr;
      size_t length = 0;
      if (encode(frame, &jpeg, &length)) {
        if(command=='?'){Serial.printf("GORECORD_JPEG %u\n", static_cast<unsigned>(length));
        Serial.write(jpeg, length);}
        free(jpeg);
      }
      esp_camera_fb_return(frame);
    }
  }
  server.handleClient();
  serveBLE();
}
