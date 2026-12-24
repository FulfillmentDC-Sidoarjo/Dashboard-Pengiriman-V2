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
    active=on;panel.classList.toggle('satellite',on);
    host.hidden=!on;$('#orbit').hidden=!on;
    $('#flat').setAttribute('aria-pressed',String(!on));$('#three').setAttribute('aria-pressed',String(on));
    if(viewer&&!viewer.isDestroyed()) viewer.useDefaultRenderLoop=on;
    if(!on){info();flat.resize();if(current)flat.focus(current)}
  }
  function fail(){
    if(blocked)return;
    blocked=true;switchVisual(false);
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
    viewer.camera.flyTo({destination:C.Rectangle.fromDegrees(...rect),duration:reduce.matches?0:.8});
  }
  function fly(g){
    if(!g?.pt||!active)return;
    const target=C.Cartesian3.fromDegrees(...g.pt);
    const h=g.r.mode==='sea'? (pilot?.bearing??Math.PI/2)-2.05:0;
    viewer.camera.cancelFlight();
    viewer.camera.flyToBoundingSphere(new C.BoundingSphere(target,380),{
      duration:reduce.matches?0:1.45,offset:new C.HeadingPitchRange(h,-.65,g.r.mode==='sea'?88000:54000)
    });
    actualFocus=g.key;
  }
  function init(){
    C=window.Cesium;
    viewer=new C.Viewer(host,{baseLayer:false,baseLayerPicker:false,animation:false,timeline:false,fullscreenButton:false,
      infoBox:false,selectionIndicator:false,navigationHelpButton:false,sceneModePicker:false,geocoder:false,homeButton:false,
      skyBox:false,skyAtmosphere:false,scene3DOnly:true,showRenderLoopErrors:false,requestRenderMode:true,
      maximumRenderTimeChange:Infinity,msaaSamples:1,shadows:false,terrainProvider:new C.EllipsoidTerrainProvider()});
    viewer.targetFrameRate=30;
    const scene=viewer.scene;
    scene.backgroundColor=C.Color.fromCssColorString('#0e1923');
    scene.globe.baseColor=C.Color.fromCssColorString('#154467');
    scene.screenSpaceCameraController.minimumZoomDistance=350;
    scene.screenSpaceCameraController.maximumZoomDistance=18000000;
    scene.screenSpaceCameraController.enableCollisionDetection=true;
    viewer.camera.setView({destination:C.Rectangle.fromDegrees(93,-12,142,8)});
    loadedTile=false;failedTiles=0;
    const initialViewer=viewer;
    setTimeout(()=>{if(viewer===initialViewer && active && !loadedTile)fail()},45000);
    const tiles=new C.UrlTemplateImageryProvider({
      url:'https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg',
      maximumLevel:8,credit:new C.Credit('NASA GIBS · Blue Marble',true)
    });
    const request=tiles.requestImage.bind(tiles);
    tiles.requestImage=(...args)=>{
      const im=request(...args);
      return im?.then?im.then(x=>{if(x)loadedTile=true;return x}):im;
    };
    tiles.errorEvent.addEventListener(()=>{if(!loadedTile && ++failedTiles>=5)setTimeout(()=>{if(!loadedTile&&active)fail()},1600)});
    viewer.imageryLayers.addImageryProvider(tiles);
    scene.renderError.addEventListener(()=>setTimeout(fail,0));
    scene.canvas.addEventListener('webglcontextlost',()=>setTimeout(fail,0),{once:true});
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
      if(!active || !pilot || reduce.matches || document.hidden)return;
      const t=performance.now()/1000;
      if(t-frame<1/24)return;
      frame=t;
      const {entity,g,bearing}=pilot;
      let pt=g.pt;
      if(g.route && g.status==='move'){
        const pct=Math.min(.95,Math.max(0,(Date.now()-g.r.start)/(g.r.end-g.r.start)));
        pt=along(g.route,pct);
      }
      const pos=C.Cartesian3.fromDegrees(...pt,1);
      entity.position=pos;
      entity.orientation=C.Transforms.headingPitchRollQuaternion(pos,new C.HeadingPitchRoll(bearing,.009*Math.sin(t*1.2),.021*Math.sin(t*.87)));
      scene.requestRender();
    });
    new ResizeObserver(()=>{if(active && viewer){viewer.resize();scene.requestRender()}}).observe(host);
  }
  function render(){
    if(!active || !viewer)return;
    const ents=viewer.entities;
    pilot=null;objects.clear();ents.suspendEvents();ents.removeAll();
    const heaps=new Map();
    // Group identical locations. Retain the selected journey as its own pick target.
    for(const g of groups){
      if(!g.pt)continue;
      const key=g===current?'focus':(g.r.mode==='sea'?'s':'r')+g.pt.map(n=>n.toFixed(groups.length>2000?1:5)).join('/')+g.simulated;
      if(!heaps.has(key))heaps.set(key,[]);
      heaps.get(key).push(g);
    }
    let models=0;
    const sets=Array.from(heaps.values()).sort((a,b)=>(b[0]===current)-(a[0]===current) || (b[0].r.mode==='sea')-(a[0].r.mode==='sea'));

    for(const items of sets){
      const g=items[0],focus=current===g,sea=g.r.mode==='sea';
      const pos=C.Cartesian3.fromDegrees(...g.pt,1),color=C.Color.fromCssColorString(states[g.status][1]);
      if(!focus && current?.pt && C.Cartesian3.distance(pos,C.Cartesian3.fromDegrees(...current.pt))<15000)continue;
      const opts={position:pos};
      let bearing=Math.PI/2;
      if(sea && (focus||(!current&&models<(innerWidth<700?5:10)))){
        models++;
        const a=g.route?along(g.route,Math.max(0,g.progress-.005)):g.r.originPt;
        const b=g.route?along(g.route,Math.min(1,g.progress+.005)):g.r.pt;
        if(a&&b)bearing=Math.PI/2-Math.atan2(b[1]-a[1],b[0]-a[0]);
        opts.orientation=C.Transforms.headingPitchRollQuaternion(pos,new C.HeadingPitchRoll(bearing,0,0));
        opts.model={uri:new URL('kapal.glb',document.baseURI).href,minimumPixelSize:focus?Math.min(220,host.clientWidth*.42):48,maximumScale:focus?3000:1700,
          silhouetteColor:focus?C.Color.CYAN:C.Color.WHITE,silhouetteSize:focus?2:1,
          lightColor:new C.Cartesian3(2.3,2.3,2.3),runAnimations:false};
      }else{
        opts.point={color,pixelSize:focus?19:sea?12:8,outlineColor:C.Color.WHITE,outlineWidth:focus?4:1.5,disableDepthTestDistance:Infinity};
      }
      if(focus||sea && !current && (opts.model||sets.length<28)){
        opts.label={text:(items.length>1?num(items.length)+' pengiriman':(g.r.ship||g.r.city||g.r.lc||'Tujuan'))+
          (g.simulated?' · Simulasi':''),font:(focus?'bold 14':'12')+'px sans-serif',showBackground:true,
          backgroundColor:C.Color.fromCssColorString(focus?'#0751c7':'#122331e6'),backgroundPadding:new C.Cartesian2(8,5),
          pixelOffset:new C.Cartesian2(0,focus?64:26),disableDepthTestDistance:Infinity};
      }
      const entity=ents.add(opts);objects.set(entity,{items});
      if(focus && sea)pilot={entity,g,bearing};
    }
    if(current?.route){
      ents.add({polyline:{positions:C.Cartesian3.fromDegreesArray(current.route.flat()),width:2.5,
        material:new C.PolylineDashMaterialProperty({color:C.Color.CYAN})}});
    }
    ents.resumeEvents();
    if(current?.pt && (actualFocus!==current.key||recenter))fly(current);
    else if(!current && queueFit)overview();
    info(current?.simulated?'Simulasi · posisi perkiraan':current?.r.mode==='sea'?'Koordinat sumber':
      groups.some(g=>g.simulated)?'Simulasi untuk kapal tanpa koordinat':'');
    queueFit=false;recenter=false;viewer.scene.requestRender();
  }
  async function sync(){
    const id=++generation;
    if(!visible||pref==='flat'||blocked){switchVisual(false);if(!visible){current=null;groups=[];objects.clear();pilot=null;viewer?.entities.removeAll()}return}
    if(active)return;
    info('Menyiapkan satelit 3D…');
    try{
      if(!window.WebGL2RenderingContext)throw Error('WebGL2');
      await load();
      if(id!==generation||!visible||pref!=='three')return;
      host.hidden=false;
      if(!viewer)init();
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
      if(key==='locate')overview();
      else cam[key==='zin'?'zoomIn':'zoomOut'](cam.positionCartographic.height*.38);
      viewer.scene.requestRender();
    };
  }
  $('#orbit').onclick=()=>{
    if(!active)return;
    const cam=viewer.camera,scene=viewer.scene;
    const center=cam.pickEllipsoid(new C.Cartesian2(host.clientWidth/2,host.clientHeight/2),scene.globe.ellipsoid);
    if(!center)return;
    cam.lookAt(center,new C.HeadingPitchRange(cam.heading+Math.PI/6,Math.min(-.28,cam.pitch),C.Cartesian3.distance(cam.positionWC,center)));
    cam.lookAtTransform(C.Matrix4.IDENTITY); scene.requestRender();
  };
  return {...flat,visible(on){if(visible!==on){visible=on;sync()}},
    set(list,area,status,fit){groups=list;current=null;pilot=null;queueFit=!!fit;flat.set(list,area,status,fit);schedule()},
    focus(g){if(g===current&&g){flat.focus(g);return}if(g!==current&&g?.key!==actualFocus)recenter=true;current=g;flat.focus(g);if(!g)actualFocus='';schedule()},
    resize(){flat.resize();if(active)viewer.resize()}};
  function schedule(){
    if(!active)return;
    cancelAnimationFrame(schedule.id);
    schedule.id=requestAnimationFrame(()=>{try{render()}catch{fail()}});
  }
}
