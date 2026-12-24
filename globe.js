'use strict';
// The vector view is independent of WebGL and remains usable during startup.
function globeBridge(flat,choose){
  const host=$('#globe'), panel=$('#mapPanel'), note=$('#globeNote');
  const slow=navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType||'');
  let pref=slow||location.protocol==='file:'?'flat':'three';
  try{if(localStorage.getItem('dp-map')==='flat')pref='flat'}catch{}
  const reduce=matchMedia('(prefers-reduced-motion:reduce)');
  let viewer, C, visible=false, active=false, pending, blocked=false, groups=[], current=null, objects=new Map(), frame=0;
  let recenter=true, actualFocus='', generation=0, pilot, failedTiles=0, loadedTile=false, queueFit=true;
  let closeUp=false, routeKeyShown='', observer, tileTimeout;
  const angles=$('#angles'), wide=$('#voyageCam'), near=$('#shipCam');
  const base='https://cdn.jsdelivr.net/npm/cesium@1.130.0/Build/Cesium/';
  function load(){
    if(window.Cesium)return Promise.resolve();
    if(pending)return pending;
    window.CESIUM_BASE_URL=base;
    pending=new Promise((resolve,reject)=>{
      const script=document.createElement('script'),css=document.createElement('link');
      const timeout=setTimeout(()=>reject(Error('Batas waktu 3D')),24000);
      css.rel='stylesheet';css.href=base+'Widgets/widgets.css';
      script.src=base+'Cesium.js';script.crossOrigin='anonymous';
      script.integrity='sha384-vTIcCmBDFf0t84HigPFG43o1lXWfxX7gm8aOdHlLUyYqSydKlm2ilgnjfplGDyqv';
      script.onload=()=>{clearTimeout(timeout);resolve()};
      script.onerror=()=>{clearTimeout(timeout);reject(Error('Jaringan 3D tidak tersedia'))};
      document.head.append(css,script);
    }).finally(()=>pending=null);
    return pending;
  }
  function info(msg=''){note.textContent=msg;note.hidden=!msg}
  function switchVisual(on){
    active=on;updateModes();panel.classList.toggle('satellite',on);
    host.hidden=!on;$('#orbit').hidden=!on;
    $('#flat').setAttribute('aria-pressed',String(!on));$('#three').setAttribute('aria-pressed',String(on));
    if(viewer&&!viewer.isDestroyed()) viewer.useDefaultRenderLoop=on;
    if(!on){info();flat.resize();if(current)flat.focus(current)}
  }
  function fail(){
    if(blocked)return;
    blocked=true;switchVisual(false);
    clearTimeout(tileTimeout);observer?.disconnect();
    if(viewer&&!viewer.isDestroyed())viewer.destroy();
    viewer=null;actualFocus='';objects.clear();pilot=null;
    toast('Peta 3D tidak tersedia. Mode 2D tetap aktif.');
  }
  function overview(){
    if(!active)return;
    const pts=groups.filter(g=>g.pt).map(g=>g.pt);
    let west=180,east=-180,north=-90,south=90;
    for(const [x,y] of pts){west=Math.min(west,x);east=Math.max(east,x);north=Math.max(north,y);south=Math.min(south,y)}
    const rect=pts.length? [Math.max(-180,west-2),Math.max(-89,south-2),Math.min(180,east+2),Math.min(89,north+2)] : [95,-11,141,7];
    viewer.camera.cancelFlight();
    viewer.camera.flyTo({destination:C.Rectangle.fromDegrees(...rect),duration:reduce.matches?0:.8});
  }
  function modelSize(){
    return closeUp?Math.min(315,host.clientWidth*.49,host.clientHeight*.53):
                    Math.min(114,host.clientWidth*.19,host.clientHeight*.26);
  }
  function labelOffset(){return Math.round(Math.min(host.clientHeight*.22,modelSize()*(closeUp?.27:.40)+11))}
  function updateModes(){
    if(!angles)return;
    // Keep the horizon clear in the close-up camera only.
    if(active && pilot){
      for(const [entity,{items}] of objects)if(items[0]!==current)entity.show=!closeUp;
    }
    angles.hidden=!active||current?.r.mode!=='sea';
    wide.textContent=current?.route?'Rute':'Area';
    wide.setAttribute('aria-pressed',String(!closeUp));
    near.setAttribute('aria-pressed',String(closeUp));
  }
  function updateNote(){
    const sea=current?.r.mode==='sea';
    note.dataset.state=sea&&!current.simulated?'source':'simulation';
    info(current?.simulated?('Simulasi · '+(current.route?Math.floor(current.progress*100)+'% perjalanan':'posisi perkiraan')):
         sea?'Koordinat sumber':groups.some(g=>g.simulated)?'Simulasi untuk kapal tanpa koordinat':'');
  }
  function course(g,p){
    const a=g.route?along(g.route,Math.max(0,p-.004)):g.r.originPt;
    const b=g.route?along(g.route,Math.min(1,p+.004)):g.r.pt;
    if(!a||!b||(b[0]===a[0]&&b[1]===a[1]))return Math.PI/2;
    return Math.atan2((b[0]-a[0])*Math.cos(a[1]*Math.PI/180),b[1]-a[1]);
  }
  function fly(g){
    if(!g?.pt||!active)return;
    const cam=viewer.camera;
    cam.cancelFlight();
    const duration=reduce.matches?0:1.18;
    const sea=g.r.mode==='sea';
    if(sea&&!closeUp&&g.route){
      let left=180,right=-180,top=-90,bottom=90;
      for(const [x,y] of g.route){
        left=Math.min(left,x);right=Math.max(right,x);top=Math.max(top,y);bottom=Math.min(bottom,y);
      }
      const lat=(top+bottom)/2,center=C.Cartesian3.fromDegrees((left+right)/2,lat);
      const w=Math.max(host.clientWidth,1),h=Math.max(host.clientHeight,1);
      const ratio=Math.max(w,h)/(2*Math.tan(cam.frustum.fov/2));
      const range=Math.max(98000,ratio*111320*Math.max(
        (right-left)*Math.cos(lat*Math.PI/180)/Math.max(w*.68,1),
        (top-bottom)/Math.max(h*.50,1)));
      cam.flyToBoundingSphere(new C.BoundingSphere(center,1),{
        duration,offset:new C.HeadingPitchRange(0,-1.3,Math.min(range,16000000))
      });
    }else{
      const angle=sea&&closeUp?(pilot?.bearing??Math.PI/2)-2.04:0;
      cam.flyToBoundingSphere(new C.BoundingSphere(C.Cartesian3.fromDegrees(...g.pt),1),{
        duration,offset:new C.HeadingPitchRange(angle,sea&&closeUp?-.54:-1.3,sea?(closeUp?65000:680000):54000)
      });
    }
    actualFocus=g.key;
  }
  function cameraMode(mode){
    if(!active||!pilot)return;
    closeUp=mode;updateModes();
    pilot.entity.model.minimumPixelSize=modelSize();
    pilot.entity.label.pixelOffset=new C.Cartesian2(0,labelOffset());
    fly(pilot.g);
    viewer.scene.requestRender();
  }
  if(wide)wide.onclick=()=>cameraMode(false);
  if(near)near.onclick=()=>cameraMode(true);
  function drawRoute(g){
    // Use the exact route and interpolation used by the 2D map.
    const route=g.route,p=Math.max(0,Math.min(1,g.progress));
    let distance=0;
    const dist=route.map((v,i)=>{
      if(i)distance+=Math.hypot(v[0]-route[i-1][0],v[1]-route[i-1][1]);
      return distance;
    });
    if(distance===0)return;
    const split=along(route,p),cut=distance*p;
    const past=route.filter((v,i)=>dist[i]<cut).concat([split]);
    const rest=[split,...route.filter((v,i)=>dist[i]>cut)];
    const add=(segments,width,material)=>{
      if(segments.length>1)viewer.entities.add({polyline:{
        positions:C.Cartesian3.fromDegreesArray(segments.flat()),width,material,arcType:C.ArcType.GEODESIC
      }});
    };
    const halo=C.Color.fromCssColorString('#145289');
    add(past,5.6,new C.PolylineOutlineMaterialProperty({color:C.Color.WHITE,outlineWidth:1.3,outlineColor:halo}));
    add(rest,3.2,new C.PolylineDashMaterialProperty({color:C.Color.WHITE,gapColor:halo.withAlpha(.42),dashLength:22}));
    for(const last of [false,true]){
      const xy=last?route[route.length-1]:route[0];
      const name=last?g.r.dest:g.r.origin;
      const left=xy[0]<=(route[0][0]+route[route.length-1][0])/2;
      const compact=host.clientWidth<550;
      const anchor=left?C.HorizontalOrigin.LEFT:C.HorizontalOrigin.RIGHT;
      const hideLabel=Math.abs(p-(last?1:0))<(compact?.26:.17);
      const endpoint=viewer.entities.add({
        position:C.Cartesian3.fromDegrees(...xy,3),
        point:{pixelSize:12,outlineWidth:2.5,color:C.Color.fromCssColorString(last?'#04a183':'#1465da'),outlineColor:C.Color.WHITE,disableDepthTestDistance:Infinity},
        label:name&&!hideLabel?{text:name.slice(0,32),font:compact?'bold 11px sans-serif':'bold 13px sans-serif',
          showBackground:true,backgroundPadding:new C.Cartesian2(8,5),fillColor:C.Color.fromCssColorString('#123453'),
          backgroundColor:C.Color.WHITE.withAlpha(.97),horizontalOrigin:anchor,
          pixelOffset:new C.Cartesian2(left?-8:8,last?-24:24),disableDepthTestDistance:Infinity}:undefined
      });
      objects.set(endpoint,{items:[g]});
    }
  }
  function init(){
    C=window.Cesium;
    viewer=new C.Viewer(host,{baseLayer:false,baseLayerPicker:false,animation:false,timeline:false,fullscreenButton:false,
      infoBox:false,selectionIndicator:false,navigationHelpButton:false,sceneModePicker:false,geocoder:false,homeButton:false,
      skyBox:false,skyAtmosphere:false,scene3DOnly:true,showRenderLoopErrors:false,requestRenderMode:true,
      maximumRenderTimeChange:Infinity,msaaSamples:innerWidth<700?1:2,shadows:false,terrainProvider:new C.EllipsoidTerrainProvider()});
    viewer.targetFrameRate=30;
    const scene=viewer.scene;
    scene.backgroundColor=C.Color.fromCssColorString('#b3d7ef');
    scene.globe.baseColor=C.Color.fromCssColorString('#4094d4');
    scene.globe.enableLighting=false;
    scene.globe.showGroundAtmosphere=false;
    scene.globe.maximumScreenSpaceError=innerWidth<700?2.25:1.6;
    // Fixed high daylight over Indonesia. Independent of the viewer's time zone.
    const sun=C.Cartesian3.normalize(C.Cartesian3.fromDegrees(94,-34),new C.Cartesian3());
    scene.light=new C.DirectionalLight({direction:C.Cartesian3.negate(sun,sun),intensity:3.5});
    scene.screenSpaceCameraController.minimumZoomDistance=350;
    scene.screenSpaceCameraController.maximumZoomDistance=18000000;
    scene.screenSpaceCameraController.enableCollisionDetection=true;
    viewer.camera.setView({destination:C.Rectangle.fromDegrees(93,-12,142,8)});
    loadedTile=false;failedTiles=0;
    const initialViewer=viewer;
    watchTiles();
    const tiles=new C.UrlTemplateImageryProvider({
      url:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
      maximumLevel:8,credit:new C.Credit('NASA GIBS · Blue Marble',true)
    });
    const request=tiles.requestImage.bind(tiles);
    tiles.requestImage=(...args)=>{
      const im=request(...args);
      return im?.then?im.then(x=>{if(x && viewer===initialViewer)loadedTile=true;return x}):im;
    };
    tiles.errorEvent.addEventListener(()=>{if(viewer===initialViewer && !loadedTile && ++failedTiles>=5)setTimeout(()=>{if(viewer===initialViewer&&!loadedTile&&active)fail()},5000)});
    // Match the Cerah preview on the NASA imagery alone, never on UI, labels or hull.
    const daylight=viewer.imageryLayers.addImageryProvider(tiles);
    daylight.brightness=2.03;
    daylight.contrast=.83;
    daylight.saturation=.91;
    daylight.hue=.151;
    daylight.gamma=1;
    scene.globe.tileLoadProgressEvent.addEventListener(n=>{
      if(!n && loadedTile && viewer===initialViewer)clearTimeout(tileTimeout);
    });
    scene.renderError.addEventListener(()=>setTimeout(()=>{if(viewer===initialViewer)fail()},0));
    scene.canvas.addEventListener('webglcontextlost',()=>setTimeout(()=>{if(viewer===initialViewer)fail()},0),{once:true});
    viewer.screenSpaceEventHandler.setInputAction(evt=>{
      const id=scene.pick(evt.position)?.id;
      const items=objects.get(id)?.items;
      if(items)choose(items);
    },C.ScreenSpaceEventType.LEFT_CLICK);
    viewer.screenSpaceEventHandler.removeInputAction(C.ScreenSpaceEventType.LEFT_DOUBLE_CLICK);
    viewer.screenSpaceEventHandler.setInputAction(evt=>{
      if(!active||!evt.endPosition)return;
      const obj=objects.get(scene.pick(evt.endPosition)?.id);
      scene.canvas.style.cursor=obj?'pointer':'grab';
      scene.canvas.title=obj?summary(obj.items[0]):'Geser untuk menjelajah. Ctrl + geser untuk memutar. Cubit atau gulir untuk zoom.';
    },C.ScreenSpaceEventType.MOUSE_MOVE);
    scene.preUpdate.addEventListener(()=>{
      if(!active||!pilot||document.hidden)return;
      const {entity,g}=pilot;
      const moving=g.route&&g.status==='move'&&g.r.end>g.r.start;
      if(!moving)return;
      const t=performance.now()/1000;
      if(t-frame<(closeUp&&!reduce.matches?1/20:1))return;
      frame=t;
      const p=Math.max(0,Math.min(.95,(Date.now()-g.r.start)/(g.r.end-g.r.start)));
      if(p===.95&&pilot.atLimit)return;
      pilot.atLimit=p===.95;
      const pt=along(g.route,p);
      const bearing=course(g,p);
      pilot.bearing=bearing;
      const pos=C.Cartesian3.fromDegrees(...pt,1);
      const rocking=closeUp&&!reduce.matches&&p<.95;
      entity.position=pos;
      entity.orientation=C.Transforms.headingPitchRollQuaternion(pos,
        new C.HeadingPitchRoll(bearing,rocking?.007*Math.sin(t*1.2):0,rocking?.017*Math.sin(t*.87):0));
      scene.requestRender();
    });
    observer=new ResizeObserver(()=>{
      if(!active||!viewer)return;
      viewer.resize();
      if(pilot){
        pilot.entity.model.minimumPixelSize=modelSize();
        pilot.entity.label.pixelOffset=new C.Cartesian2(0,labelOffset());
      }
      scene.requestRender();
    });
    observer.observe(host);
  }
  function render(){
    if(!active || !viewer)return;
    const ents=viewer.entities;
    pilot=null;objects.clear();ents.suspendEvents();ents.removeAll();

    if(routeKeyShown!==(current?.key||'')){
      closeUp=!!(current?.r.mode==='sea'&&!current?.route);
      routeKeyShown=current?.key||'';
    }
    updateModes();
    const heaps=new Map();
    // Group identical locations. Retain the selected journey as its own pick target.
    for(const g of groups){
      if(!g.pt)continue;
      const key=g===current?'focus':(g.r.mode==='sea'?'s':'r')+g.pt.map(n=>n.toFixed(groups.length>2000?1:5)).join('/')+g.simulated;
      if(!heaps.has(key))heaps.set(key,[]);
      heaps.get(key).push(g);
    }
    let models=0;
    const target=current?.pt && C.Cartesian3.fromDegrees(...current.pt);
    // Keep background markers clear of both port captions in the selected voyage.
    const ports=current?.route?[current.route[0],current.route.at(-1)].map(p=>C.Cartesian3.fromDegrees(...p)):[];
    const margin=ports.length?Math.min(135000,Math.max(10000,
      C.Cartesian3.distance(...ports)*65/Math.max(215,host.clientWidth*.68))):0;
    const budget=innerWidth<700?5:10;
    const sets=Array.from(heaps.values()).sort((a,b)=>(b[0]===current)-(a[0]===current) || (b[0].r.mode==='sea')-(a[0].r.mode==='sea'));

    for(const items of sets){
      const g=items[0],focus=current===g,sea=g.r.mode==='sea';
      const pos=C.Cartesian3.fromDegrees(...g.pt,1),color=C.Color.fromCssColorString(states[g.status][1]);
      if(!focus && target && C.Cartesian3.distance(pos,target)<(current.route&&!closeUp ? 42000:15000))continue;
      if(!focus && ports.some(p=>C.Cartesian3.distance(pos,p)<margin))continue;
      const opts={position:pos,show:focus||!closeUp};
      let bearing=Math.PI/2;
      if(sea && (focus||(!current&&models<budget))){
        models++;
        bearing=course(g,g.progress);
        opts.orientation=C.Transforms.headingPitchRollQuaternion(pos,new C.HeadingPitchRoll(bearing,0,0));
        opts.model={uri:new URL('kapal.glb',document.baseURI).href,
          minimumPixelSize:focus?modelSize():46,maximumScale:focus?2400:1250,
          silhouetteColor:C.Color.WHITE,silhouetteSize:focus?1.05:.75,
          lightColor:new C.Cartesian3(8.1,8.15,8.3),runAnimations:false,
          color:C.Color.fromCssColorString('#e9f3ff'),colorBlendMode:C.ColorBlendMode.MIX,colorBlendAmount:.075};
      }else{
        opts.point={color,pixelSize:focus?19:sea?12:8,outlineColor:C.Color.WHITE,outlineWidth:focus?4:1.5,disableDepthTestDistance:Infinity};
      }
      if(focus||sea && !current && (opts.model||sets.length<28)){
        opts.label={text:(items.length>1?num(items.length)+' pengiriman':(g.r.ship||g.r.city||g.r.lc||'Tujuan'))+
          (g.simulated?' · Simulasi':''),font:(focus?'bold 14':'12')+'px sans-serif',showBackground:true,
          backgroundColor:C.Color.fromCssColorString(focus?'#0a3656f0':'#11344ce6'),backgroundPadding:new C.Cartesian2(8,5),
          pixelOffset:new C.Cartesian2(0,focus?labelOffset():26),disableDepthTestDistance:Infinity};
      }
      const entity=ents.add(opts);objects.set(entity,{items});
      if(focus && sea)pilot={entity,g,bearing};
    }
    if(current?.route)drawRoute(current);
    ents.resumeEvents();
    if(current?.pt && (actualFocus!==current.key||recenter))fly(current);
    else if(!current && queueFit)overview();
    updateNote();
    queueFit=false;recenter=false;viewer.scene.requestRender();
  }
  function watchTiles(){
    clearTimeout(tileTimeout);
    tileTimeout=setTimeout(()=>{if(active && viewer && !loadedTile)fail()},30000);
  }
  async function sync(){
    const id=++generation;
    if(!visible||pref==='flat'||blocked){clearTimeout(tileTimeout);switchVisual(false);if(!visible){current=null;groups=[];objects.clear();pilot=null;viewer?.entities.removeAll();actualFocus='';routeKeyShown=''}return}
    if(active)return;
    note.dataset.state='loading';info('Memuat satelit cerah…');
    try{
      if(!window.WebGL2RenderingContext)throw Error('WebGL2');
      await load();
      if(id!==generation||!visible||pref!=='three')return;
      host.hidden=false;
      if(!viewer)init();else if(!loadedTile)watchTiles();
      switchVisual(true);viewer.resize();queueFit=true;recenter=true;render();
    }catch(error){if(id===generation)fail()}
  }
  for(const key of ['flat','three'])$('#'+key).onclick=()=>{
    pref=key;blocked=false;
    try{localStorage.setItem('dp-map',key)}catch{}
    sync();
  };
  for(const key of ['zin','zout','locate']){
    const b=$('#'+key),old=b.onclick;
    b.onclick=()=>{
      if(!active)return old?.();
      const cam=viewer.camera;
      if(key==='locate'){
        if(pilot){
          closeUp=false;updateModes();
          pilot.entity.model.minimumPixelSize=modelSize();
          pilot.entity.label.pixelOffset=new C.Cartesian2(0,labelOffset());
        }
        overview();
      }
      else cam[key==='zin'?'zoomIn':'zoomOut'](cam.positionCartographic.height*.38);
      viewer.scene.requestRender();
    };
  }
  $('#orbit').onclick=()=>{
    if(!active)return;
    const cam=viewer.camera,scene=viewer.scene;
    const center=cam.pickEllipsoid(new C.Cartesian2(host.clientWidth/2,host.clientHeight/2),scene.globe.ellipsoid);
    if(!center)return;
    cam.cancelFlight();
    cam.lookAt(center,new C.HeadingPitchRange(cam.heading+Math.PI/6,Math.min(-.28,cam.pitch),C.Cartesian3.distance(cam.positionWC,center)));
    cam.lookAtTransform(C.Matrix4.IDENTITY); scene.requestRender();
  };
  return {...flat,visible(on){if(visible!==on){visible=on;sync()}},
    set(list,area,status,fit){groups=list;current=null;pilot=null;queueFit=!!fit;flat.set(list,area,status,fit);schedule()},
    focus(g){if(g===current&&g){flat.focus(g);if(active){updateNote();schedule()}return}if(g!==current&&g?.key!==actualFocus)recenter=true;current=g;flat.focus(g);if(!g)actualFocus='';schedule()},
    resize(){flat.resize();if(active)viewer.resize()}};
  function schedule(){
    if(!active)return;
    cancelAnimationFrame(schedule.id);
    schedule.id=requestAnimationFrame(()=>{try{render()}catch{fail()}});
  }
}
