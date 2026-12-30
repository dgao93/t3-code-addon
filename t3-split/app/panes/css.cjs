"use strict";

module.exports = (core) => {
  const CSS = `
[data-t3s-section-label]{font-size:0 !important}
[data-t3s-section-label] > *{display:none !important}
[data-t3s-section-label]::before{content:attr(data-t3s-section-label);font-size:14px;font-weight:500;color:var(--foreground)}
[data-t3s-section-label][data-draft-project-trigger]::after{content:" \\25be";font-size:12px;color:var(--muted-foreground)}
[data-sidebar-row][aria-current="page"]:not(:hover){background-color:transparent !important}
html.t3s-split main, html.t3s-split main *{-webkit-app-region:no-drag !important}
html.t3s-split [data-slot="popover-positioner"]:has(> [data-slot="popover-popup"][role="dialog"][aria-label="Update release notes"]:not([aria-modal="true"])){
  translate:calc(12px - 50%) 0 !important;
  max-width:calc(var(--t3s-sbr, 100vw) - 40px) !important;
}
html.t3s-split [data-slot="popover-popup"][role="dialog"][aria-label="Update release notes"]:not([aria-modal="true"]){
  box-sizing:border-box;max-width:calc(var(--t3s-sbr, 100vw) - 40px) !important;min-width:0 !important;overflow-wrap:anywhere;
}
html.t3s-ubar-on #t3s-target{bottom:32px}
#t3s-stills{position:fixed;z-index:45;overflow:hidden;background:var(--background,#191919)}
#t3s-stills img{position:absolute;display:block;object-fit:cover;object-position:left top;user-select:none}
#t3s-target{position:fixed;top:46px;bottom:6px;z-index:2147483646;pointer-events:none;box-sizing:border-box;border:2px solid #3FA96B;border-radius:12px;background:rgba(25,25,25,.45);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;transition:left .08s,width .08s}
#t3s-target span{font:500 14px "Segoe UI",system-ui,sans-serif;color:#fff;padding:6px 12px;border-radius:8px;background:#3FA96B}
#t3s-toast{position:fixed;left:12px;bottom:44px;z-index:2147483646;max-width:300px;box-sizing:border-box;padding:8px 12px;border:1px solid var(--border,#2C2C2C);border-radius:8px;background:var(--popover,#252525);color:var(--popover-foreground,#EFEFEF);box-shadow:0 8px 24px rgba(0,0,0,.4);font:400 13px/18px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;pointer-events:none;opacity:0;transform:translateY(6px);transition:opacity .15s,transform .15s}
#t3s-toast.on{opacity:1;transform:none}
#t3s-target.bad{border-color:#5A5A5A}
#t3s-target.bad span{background:#303030;color:#9E9E9E}
#t3s-rename{position:fixed;z-index:2147483646;box-sizing:border-box;margin:0;padding:0 6px;border:0;border-radius:6px;outline:none;background:var(--card,#262626);color:var(--card-foreground,#EFEFEF);box-shadow:inset 0 0 0 1px var(--foreground,#EFEFEF)}
#t3s-rename::selection{background:rgba(63,169,107,.45);color:#fff}
div.absolute.inset-0.items-center:has(> .chat-composer-lane){align-items:flex-end !important}
div.absolute.inset-0.items-center:has(> .chat-composer-lane) [class*="group/composer-context"]{display:none !important}
[class*="right-[var(--workspace-controls-right)]"] div.flex.h-full.shrink-0 > span:nth-child(n+2){display:none !important}
.messages-timeline-scroll{background-color:var(--background) !important}
html.t3s-strip::after{content:"";position:fixed;top:0;right:0;left:var(--t3s-sbr,0px);height:var(--t3s-strip-h,40px);box-sizing:border-box;border-bottom:1px solid #2C2C2C;background:var(--background);z-index:2147483640;-webkit-app-region:drag}
html.t3s-viewer-over body *{-webkit-app-region:no-drag !important}
html.t3s-viewer-over::before{content:"";position:fixed;top:0;left:0;right:0;height:var(--t3s-strip-h,40px);background:rgba(0,0,0,.75);z-index:2147483641;pointer-events:none}
html.t3s-viewer-over.t3s-strip::after{left:0 !important}
`;
  const PANE_CSS = `
html,body{background:var(--background) !important}
::-webkit-scrollbar{width:8px !important;height:8px !important}
::-webkit-scrollbar-track{background:transparent !important}
::-webkit-scrollbar-thumb{background:#3A3A3A !important;border-radius:4px !important}
[data-slot="sidebar"]{display:none !important}
[data-sidebar="trigger"]{visibility:hidden !important}
html.t3s-notlast [class*="right-[var(--workspace-controls-right)]"]{right:44px !important}
html.t3s-notlast header{padding-right:84px !important}
html.t3s-notlast [data-right-panel-tabbar].pr-3{padding-right:44px !important}
header nav ol > li:not(:last-child){display:none !important}
header > div.flex.min-w-0.flex-1{padding-right:0 !important}
#t3s-close{position:fixed;top:10px;right:8px;z-index:2147483645;width:32px;height:32px;padding:0;display:flex;align-items:center;justify-content:center;border:0;border-radius:8px;background:transparent;color:#9E9E9E;cursor:pointer;-webkit-app-region:no-drag}
#t3s-close:hover{background:#303030;color:#EFEFEF}
html.t3s-solo #t3s-close{display:none !important}
#t3s-sidebar{display:none;position:fixed;top:10px;left:12px;z-index:2147483645;width:32px;height:32px;padding:0;border:0;border-radius:8px;background:transparent;color:#9E9E9E;cursor:pointer;align-items:center;justify-content:center;-webkit-app-region:no-drag}
#t3s-sidebar:hover{background:#303030;color:#EFEFEF}
html.t3s-sbbtn #t3s-sidebar{display:flex}
html:not(.t3s-sbbtn) header{padding-left:20px !important}
html.t3s-sbbtn header{padding-left:48px !important}
#t3s-bar{position:fixed;left:0;top:0;bottom:0;width:6px;z-index:2147483645;cursor:col-resize;background:linear-gradient(to right,#2C2C2C 0,#2C2C2C 1px,transparent 1px);-webkit-app-region:no-drag}
#t3s-bar:hover,#t3s-bar.on{background:linear-gradient(to right,#3FA96B 0,#3FA96B 2px,transparent 2px)}
header,.drag-region{-webkit-app-region:no-drag !important}
html.t3s-pdrag,html.t3s-pdrag *{cursor:grabbing !important;user-select:none !important}
html.t3s-plift::before{content:"";position:fixed;inset:0;z-index:2147483647;pointer-events:none;box-sizing:border-box;border:1px solid rgba(255,255,255,.22);border-radius:12px;box-shadow:0 0 0 16px var(--background,#191919),inset 0 0 0 1px rgba(0,0,0,.45),inset 0 0 32px rgba(0,0,0,.45)}
#t3s-pop,#t3s-dock{display:none;position:fixed;top:10px;right:44px;z-index:2147483645;width:32px;height:32px;padding:0;align-items:center;justify-content:center;border:0;border-radius:8px;background:transparent;color:#9E9E9E;cursor:pointer;-webkit-app-region:no-drag}
#t3s-dock{right:8px}
#t3s-pop:hover,#t3s-dock:hover{background:#303030;color:#EFEFEF}
html.t3s-canpop:not(.t3s-popout) #t3s-pop{display:flex}
html.t3s-canpop:not(.t3s-popout) [class*="right-[var(--workspace-controls-right)]"]{right:80px !important}
html.t3s-canpop:not(.t3s-popout) header{padding-right:120px !important}
html.t3s-canpop:not(.t3s-popout) [data-right-panel-tabbar].pr-3{padding-right:80px !important}
html.t3s-popout #t3s-dock{display:flex}
html.t3s-popout #t3s-close,html.t3s-popout #t3s-bar,html.t3s-popout #t3s-sidebar{display:none !important}
html.t3s-popout,html.t3s-popout *{-webkit-app-region:no-drag !important}
html.t3s-viewer-wait [data-t3s-vwait]{opacity:0 !important}
html.t3s-viewer-full #t3s-close,html.t3s-viewer-full #t3s-pop,html.t3s-viewer-full #t3s-dock,html.t3s-viewer-full #t3s-sidebar,html.t3s-viewer-full #t3s-bar{display:none !important}
#t3s-dimmer{position:fixed;inset:0;z-index:2147483644;pointer-events:none;background:var(--background);opacity:0}
#t3s-dimmer.on{opacity:.25}
`;

  return { CSS, PANE_CSS };
};
