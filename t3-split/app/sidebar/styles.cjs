"use strict";
module.exports = `
.t3w-list{list-style:none;min-width:0;padding:0;margin:0}
.t3w-list[data-group-line]{position:relative}
.t3w-list[data-group-line]::before{content:"";position:absolute;inset:-2px auto -1px var(--t3w-group-x);width:var(--t3f-w);background:var(--t3w-group-color);opacity:var(--t3w-group-opacity);pointer-events:none;z-index:2}
.t3w-list button{position:relative;box-sizing:border-box;display:flex;align-items:center;gap:6px;width:100%;min-width:0;height:36px;padding:0 10px 0 calc(var(--t3w-start) + 16px);color:var(--sidebar-foreground);background:transparent;border:0;border-radius:6px;cursor:pointer;text-align:left;font:inherit;font-size:13px}
.t3s-member:not(.t3s-archive-toggle):has(+ .t3w-list + .t3s-member){--t3f-bg:linear-gradient(var(--t3f-c),var(--t3f-c));--t3f-bp:var(--t3f-ex) 0}
.t3w-list button:hover,.t3w-list button[aria-current]{background-color:var(--sidebar-row-hover,var(--sidebar-accent))}
.t3w-list button:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3w-list span{min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3w-list small{font-size:12px;font-weight:500;color:var(--color-blue-400,#60a5fa);white-space:nowrap}
.t3w-list [data-needs] small{color:var(--color-warning,#d59628)}
.t3ph{list-style:none;min-width:0;margin:0 0 3px;padding:0}
.t3ph button{appearance:none;background:none;border:none;border-radius:6px;cursor:pointer}
.t3ph .t3ph-toggle,.t3ph .t3ph-item{display:flex;align-items:center;width:100%;box-sizing:border-box;text-align:left;gap:10px;color:var(--sidebar-muted-foreground);font:400 13px/18px "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif}
.t3ph .t3ph-toggle{padding:0 10px 0 36px;gap:8px;min-height:32px}
.t3ph .t3ph-more{display:flex;align-items:center;gap:8px;padding:6px 10px 6px 56px;width:100%;text-align:left;color:var(--sidebar-muted-foreground);font-size:13px}
.t3f-total{margin-left:auto;white-space:nowrap;font-variant-numeric:tabular-nums}
.t3ph-more::after,.t3f-more::after{margin-left:auto}
.t3ph .t3ph-item{padding:6px 10px 6px 56px;min-height:34px}
.t3ph .t3ph-item span:first-child{flex:1;min-width:0;overflow-wrap:anywhere;white-space:normal}
.t3ph .t3ph-item span:last-child{flex:none;color:var(--sidebar-muted-foreground);font-size:11px;font-variant-numeric:tabular-nums}
.t3ph button.t3ph-item{color:color-mix(in srgb, var(--sidebar-foreground) 75%, transparent)}
.t3ph button:hover{background:var(--sidebar-row-hover);color:var(--sidebar-foreground)}
.t3ph button:focus-visible{outline:2px solid var(--ring);outline-offset:-2px;color:var(--sidebar-foreground)}
.t3ph button[aria-current=page]{background:var(--sidebar-row-active);color:var(--sidebar-foreground);font-weight:500}

[data-slot="tooltip-popup"][data-t3f-chat-card]{display:none !important}
[data-slot="tooltip-positioner"][data-t3f-settle-tip]{
  position:fixed !important;inset:0 auto auto 0 !important;width:max-content !important;max-width:calc(var(--t3f-limit) - 5px) !important;
  translate:none !important;transition:none !important;pointer-events:none !important;
  transform:translate(clamp(5px,calc(var(--t3f-center) - 50%),calc(var(--t3f-limit) - 100%)),calc(var(--t3f-above) - 100%)) !important
}
[data-t3f-settle-tip] [data-slot="tooltip-popup"]{transform-origin:50% 100% !important}
.t3q{order:-2147483647 !important;list-style:none;min-width:0;container-type:inline-size;flex:none}
.t3q-saved{list-style:none;order:-2147483646 !important;min-width:0}
.t3q-saved button{display:flex;align-items:center;gap:8px;width:100%;padding:6px 10px;min-height:36px;border-radius:6px;color:var(--sidebar-foreground);text-align:left;font:inherit}
.t3q-saved button:hover,.t3q-saved button:focus-visible{background:var(--sidebar-row-hover)}
.t3q-saved button span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3q-saved button::after{content:"Draft";font-size:12px;color:var(--muted-foreground)}
.t3q-saved[data-typed] button::after{content:"Copy"}
[data-t3q-view=projects]:not([data-t3q-with~=scratch])>[data-t3q-scratch],
[data-t3q-view=scratch]>:not(.t3q):not([data-t3q-scratch]):not([data-t3q-draft]),
[data-t3q-view=projects]:not([data-t3q-with~=scheduled])>.t3s-sched,
[data-t3q-view=scheduled]>:not(.t3q):not(.t3s-sched):not([data-typed]),
[data-t3q-view=archive]>:not(.t3q):not([data-typed]){display:none !important}
[data-t3q-view=archive]>[data-typed]{order:-2147483648 !important}
[data-t3q-view]:not([data-t3q-view=archive])>.t3q,.t3q>[role=group]{position:sticky;top:0;z-index:12;background:var(--sidebar,var(--background))}
[data-t3q-view=scheduled]>.t3s-sched>.t3s-rows{display:flex !important}
[data-t3q-view=scheduled]>.t3s-sched{margin-top:0}
[data-t3q-view=projects]>.t3s-sched:has(>.t3s-rows>*)::before{content:"Scheduled";display:block;padding:4px 10px;font-size:12px;font-weight:500;color:var(--sidebar-muted-foreground,var(--sidebar-foreground))}
.t3q>[role=group] button[hidden]{display:none}
.t3q>[role=group] .t3q-gear{flex:0 0 auto;padding:6px}
.t3o-lone{position:fixed;left:12px;bottom:44px;z-index:40;display:flex;align-items:center;gap:6px;border:1px solid var(--border);border-radius:6px;padding:5px 9px;background:var(--popover,var(--background));color:var(--popover-foreground,var(--foreground));font:400 12px "Segoe UI",system-ui,sans-serif;cursor:pointer;-webkit-app-region:no-drag}
html.t3s-ubar-on .t3o-lone{bottom:76px}
.t3o{position:fixed;inset:0;z-index:2147483600;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(0,0,0,.45);-webkit-app-region:no-drag}
.t3o-box{display:flex;flex-direction:column;box-sizing:border-box;width:min(560px,100%);max-height:100%;border:1px solid var(--border);border-radius:12px;background:var(--popover,var(--background));color:var(--popover-foreground,var(--foreground));font:400 14px/1.4 "Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;box-shadow:0 12px 32px rgba(0,0,0,.35)}
.t3o-head{display:flex;align-items:center;gap:8px;padding:14px 18px 10px}
.t3o-head h2{flex:1;margin:0;font-size:16px;font-weight:600}
.dark .t3o{color-scheme:dark}
.t3o button[hidden]{display:none}
.t3o-list{flex:1 1 auto;min-height:0;overflow:auto;padding:0 18px 10px}
.t3o-list h3{margin:14px 0 4px;font-size:12px;font-weight:600;color:var(--muted-foreground)}
.t3o-list p{margin:0 0 4px;font-size:12px;color:var(--muted-foreground)}
.t3o-row{display:flex;gap:10px;padding:6px 8px;margin:0 -8px;border-radius:6px;cursor:pointer}
.t3o-row:hover{background:var(--accent)}
.t3o-row input{flex:none;width:16px;height:16px;margin:2px 0 0;accent-color:var(--primary,#3FA96B)}
.t3o-row small{display:block;font-size:12px;color:var(--muted-foreground)}
.t3o button{appearance:none;border:1px solid var(--border);border-radius:6px;background:none;color:inherit;font:inherit;font-size:13px;padding:5px 11px;cursor:pointer}
.t3o button:hover{background:var(--accent)}
.t3o :is(button,input):focus-visible{outline:2px solid var(--ring);outline-offset:1px}
.t3o-foot{display:flex;flex-wrap:wrap;gap:8px;padding:10px 18px 14px;border-top:1px solid var(--border)}
.t3o-foot button:last-child{margin-left:auto}
.t3q>[role=group]{display:flex;flex-wrap:wrap;align-items:stretch;gap:2px;border-bottom:1px solid color-mix(in srgb,var(--sidebar-foreground) 10%,transparent);padding:4px 0 6px}
.t3q button{appearance:none;border:0;background:none;color:var(--sidebar-muted-foreground,var(--sidebar-foreground));min-width:0;cursor:pointer;display:flex;align-items:center;border-radius:6px}
.t3q>[role=group] button{font-size:12px;font-weight:500;gap:4px;justify-content:center;padding:6px 4px;white-space:nowrap;flex:1 0 auto}
.t3q>[role=group] span{width:6px;height:6px;border-radius:50%;flex:none}
.t3q>[role=group] span:not([class]){display:none}
.t3q>[role=group] .t3q-unknown{background:var(--sidebar-muted-foreground,var(--muted-foreground))}
.t3q button:hover{background:var(--sidebar-row-hover)}
.t3q button:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3q button[aria-pressed=true]{background:var(--sidebar-row-active);color:var(--sidebar-foreground);font-weight:600}
.t3q-caption{font-size:12px;color:var(--sidebar-muted-foreground);padding:10px}
.t3q-list button{width:100%;gap:8px;text-align:left;padding:0 10px;min-height:36px;font-size:14px}
.t3q-list .t3q-new{position:relative;padding-left:36px;color:var(--sidebar-muted-foreground)}
.t3q-list .t3q-new::before{content:"+";position:absolute;left:14px;font-size:16px;line-height:1}
.t3q-list .t3q-new:is(:hover,:focus-visible){color:var(--sidebar-foreground)}
.t3q .t3a-top{padding:10px 5px 4px}
.t3a-top input{width:100%;min-width:0;box-sizing:border-box;font:inherit;font-size:13px;background:var(--background);color:var(--sidebar-foreground);border:1px solid var(--sidebar-border,var(--border));border-radius:7px;padding:7px 9px}
.t3a-top input:focus-visible{outline:2px solid var(--ring);outline-offset:1px}
.t3a-count,.t3a-notice,.t3a-meta{font-size:12px;line-height:17px;color:var(--sidebar-muted-foreground,var(--muted-foreground))}
.t3a-count,.t3a-notice:not(:empty){margin:8px 4px 0;overflow-wrap:anywhere}
.t3a-row{display:flex;align-items:center;gap:8px;padding:8px 7px;border-radius:7px;min-height:48px}
.t3a-row:hover,.t3a-row:focus-within{background:var(--sidebar-row-hover)}
.t3a-row>div{min-width:0;flex:1}
.t3a-name{font-size:13px;line-height:18px;color:var(--sidebar-foreground);overflow-wrap:anywhere;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.t3a-meta{margin-top:2px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3q-list .t3a-restore{width:auto;min-height:27px;padding:3px 7px;border:1px solid var(--sidebar-border,var(--border));font-size:12px;font-weight:500;color:var(--sidebar-foreground)}
.t3q-list .t3a-restore:hover{background:var(--sidebar-accent,var(--accent))}
.t3q-list .t3a-restore:disabled{opacity:.65;cursor:wait}
.t3q-list .t3a-more{justify-content:center;font-size:13px}
@container (max-width:210px){.t3a-row{gap:4px;align-items:stretch;flex-direction:column}.t3q-list .t3a-restore{align-self:flex-start}}
@container (max-width:244px){.t3q>[role=group] button{font-size:11px;padding:6px 2px;gap:2px}}
li[data-t3f]{position:relative}
li[data-thread-item]{content-visibility:visible !important;contain-intrinsic-size:none !important}
li[data-t3f]::before{content:"";position:absolute;inset:-2px 0 -1px 0;pointer-events:none;z-index:2;background-image:var(--t3f-bg,none);background-position:var(--t3f-bp,0 0);background-size:var(--t3f-w,1px) 100%;background-repeat:no-repeat}
li[data-t3f-d]::after{content:"";position:absolute;pointer-events:none;z-index:2;left:var(--t3f-ex);top:-2px;width:12px;height:calc(50% + 2px);box-sizing:border-box;border-left:var(--t3f-w,1px) solid var(--t3f-c);border-bottom:var(--t3f-w,1px) solid var(--t3f-c);border-bottom-left-radius:6px}
li[data-t3f-glast] > span[aria-hidden] > span.w-px{display:none}
li[data-t3f-hide],li[data-t3f-merged]{display:none !important}
li[data-t3f-sec]:not([data-thread-item]){height:auto;padding-top:0;margin-top:8px}
li[data-t3f-sec]:not([data-thread-item]) > button[data-sidebar-row^="group:"]{height:32px;padding:0 10px;gap:8px}
button[data-sidebar-row^="group:"][aria-expanded]{padding-right:10px}
button[data-sidebar-row^="group:"][aria-expanded] > svg:first-child{order:9;flex:none;width:12px;height:12px;color:var(--sidebar-muted-foreground)}
button[data-sidebar-row^="group:"] + span:has([data-sidebar-action-for]){right:26px}
li:is(:hover,:has([data-sidebar-action-for]:focus-visible,[data-popup-open])) > button[data-sidebar-row^="group:"][aria-expanded] > span.tabular-nums:last-child{min-width:24px;opacity:0}
li[data-t3f-sec]:is(:hover,:focus-within,:has([data-popup-open])) > button[data-sidebar-row^="group:"] > svg:first-child{margin-left:24px}
button[data-sidebar-row^="folder:"][aria-expanded]{padding-right:10px;column-gap:8px}
button[data-sidebar-row^="shelf:"][aria-expanded]{padding-right:8px}
button:is([data-sidebar-row^="group:settled:"],[data-sidebar-row^="group:snoozed:"]){padding-left:18px}
button:is([data-sidebar-row^="group:settled:"],[data-sidebar-row^="group:snoozed:"]) span.truncate{font-weight:400;font-size:13px}
button:is([data-sidebar-row^="group:settled:"],[data-sidebar-row^="group:snoozed:"]):not(:hover,:focus-visible,[data-active="true"]) span.truncate{color:var(--sidebar-muted-foreground)}
button[data-sidebar-row$=":more"]{padding-right:10px}
button[data-sidebar-row$=":more"] > svg:first-child{order:9;margin-left:auto;width:12px;height:12px;rotate:-90deg}
button[data-sidebar-row$=":more"] > svg:first-child.rotate-180{rotate:0deg}
li[data-t3f-sec] > button[data-sidebar-row^="group:"] span.truncate{font-size:var(--t3f-sfs,inherit);font-weight:var(--t3f-sfw,inherit);color:var(--t3f-sfc,inherit)}
li[data-t3f-sec] > button[data-sidebar-row^="group:"] span.tabular-nums{display:none}
li[data-t3f-sec]:not([data-thread-item]) > [data-slot="menu-trigger"]{opacity:0}
li[data-t3f-sec]:not([data-thread-item]):hover > [data-slot="menu-trigger"],li[data-t3f-sec]:not([data-thread-item]) > [data-slot="menu-trigger"]:focus-visible,li[data-t3f-sec]:not([data-thread-item]) > [data-slot="menu-trigger"][data-pressed],li[data-t3f-sec]:not([data-thread-item]) > [data-slot="menu-trigger"][data-popup-open]{opacity:1}
li[data-t3f-sec][data-thread-item] > span[aria-hidden]{display:none}
li[data-t3f-sec][data-thread-item] [data-sidebar-row] > div > span:first-child:not([dir]){display:none}
li[data-t3f-sec][data-thread-item]{padding-inline-start:0}
li[data-t3f-sec][data-thread-item] > [data-sidebar-row]{padding-inline-start:36px}
li[data-thread-item] [data-sidebar-row]:not([aria-current="page"]):not([aria-current="true"]) span[dir]{font-weight:400 !important}
li[data-thread-item] > [data-sidebar-row].opacity-70{opacity:1 !important}
li[data-thread-item] [data-sidebar-row]:not([aria-current="page"]):not([aria-current="true"]):not(:hover):not(:focus-visible) span[dir]{color:color-mix(in srgb, var(--sidebar-foreground) 75%, transparent) !important}
li[data-t3f-home],li[data-t3f-run],li[data-t3f-hp]{display:none !important}
[data-t3f-drop]{border-radius:8px;box-shadow:inset 0 0 0 1.5px color-mix(in srgb, var(--info, #4C8DFF) 80%, transparent) !important;background:color-mix(in srgb, var(--info, #4C8DFF) 12%, transparent) !important}
.t3f-hmore{display:flex;flex-direction:column;margin-top:1px}
.t3f-home.folded .t3f-hmore{display:none}
[data-slot="sidebar-inner"] [data-slot="scroll-area-scrollbar"]{display:none !important}
[data-t3f-more-below]{mask-image:linear-gradient(to bottom,#000 calc(100% - 14px),transparent)}
@media (forced-colors:active){[data-t3f-more-below]{mask-image:none}}
.t3d-card{position:fixed;z-index:2147483646;pointer-events:none;margin:0 !important;padding:3px;display:flex;flex-direction:column;gap:1px;list-style:none;box-sizing:border-box;border:1px solid rgba(255,255,255,.12);border-radius:12px;background:var(--sidebar,#1F1F1F);box-shadow:0 10px 28px rgba(0,0,0,.5);overflow:hidden}
.t3d-card *{pointer-events:none !important}
.t3d-card > li{list-style:none}
.t3d-src{opacity:0 !important}
.t3d-card [data-slot="project-monogram"]{display:none !important}
.t3d-card > li.t3d-row{border-radius:8px;font-size:15px}
.t3d-card .bg-sidebar-row-active{background:transparent !important}
.t3d-card .opacity-70{opacity:1 !important}
.t3d-card li.t3d-row span[dir]{font-weight:400 !important;color:color-mix(in srgb, var(--sidebar-foreground) 75%, transparent) !important}
.t3d-card.t3ph button.t3ph-item.t3d-cur{font-weight:500;color:var(--sidebar-foreground)}
.t3d-card li.t3d-row .t3d-cur span[dir],.t3d-card li.t3d-row span[dir].t3d-cur{font-weight:500 !important;color:var(--sidebar-foreground) !important}
.t3d-slide{transition:translate .15s ease;position:relative}
html.t3d-dragging, html.t3d-dragging *{cursor:grabbing !important;user-select:none !important}
.t3-rename{all:unset;box-sizing:border-box;display:block;width:100%;min-width:0;height:30px;margin:0;padding:0 8px;font:inherit;color:var(--sidebar-foreground);text-transform:inherit;background:var(--sidebar);border:1px solid color-mix(in srgb, var(--sidebar-foreground) 70%, transparent);border-radius:var(--control-radius, 8px)}
.t3-rename::selection{background:var(--accent);color:var(--sidebar-foreground)}
.t3f-hh:has(.t3-rename){background:transparent !important;padding-left:2px}
.t3f-home{list-style:none;margin:8px 0 2px}
.t3f-hh{display:flex;align-items:center;gap:8px;height:32px;padding:0 10px;border-radius:8px;cursor:pointer;user-select:none;outline:none}
.t3f-heading:hover .t3f-hh,.t3f-hh:focus-visible{background:var(--sidebar-row-hover)}
.t3f-home .t3f-plus:disabled{display:none}
.t3f-hh .n{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:var(--t3f-sfs,14px);font-weight:var(--t3f-sfw,500);color:var(--t3f-sfc,var(--sidebar-foreground))}
.t3f-hh{position:relative}
.t3f-hh > svg.hcv{flex:none;width:12px;height:12px;color:var(--sidebar-muted-foreground);transition:transform .15s}
.t3f-plus{all:unset;box-sizing:border-box;position:absolute;right:24px;top:4px;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;border-radius:var(--control-radius, 8px);color:var(--muted-foreground, var(--sidebar-muted-foreground));cursor:pointer;opacity:0}
.t3f-plus[hidden]{display:none}
.t3f-plus svg{width:14px;height:14px;pointer-events:none}
.t3f-tail{display:inline-flex;align-items:center;gap:10px;flex:0 1 auto;min-width:0;max-width:65%}
.t3f-tail .t3f-cnt{flex:none}
.t3f-prog{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3f-hh:has(.t3-rename) .t3f-prog{display:none}
button[data-sidebar-row^="folder:"] span[data-t3f-prog]::before{content:attr(data-t3f-prog);display:inline-block;vertical-align:bottom;max-width:16ch;margin-right:10px;overflow:hidden;text-overflow:ellipsis;visibility:visible;white-space:nowrap;font-size:var(--t3f-fs,12px);font-weight:400;color:var(--sidebar-muted-foreground, currentColor)}
button[data-sidebar-row^="folder:"] > span[aria-hidden="true"]:first-child:has(> svg.lucide-message-square-dashed){display:none}
.t3f-heading{position:relative}
.t3f-heading:has(.t3f-plus:not([hidden],:disabled)) .t3f-cnt{min-width:16px;text-align:right}
.t3f-heading:hover:has(.t3f-plus:not([hidden],:disabled)) .t3f-cnt,.t3f-heading:has(.t3f-plus:focus-visible) .t3f-cnt,.t3f-heading:has(.t3f-plus[data-open]) .t3f-cnt{visibility:hidden}
.t3f-heading:hover .t3f-plus,.t3f-plus:focus-visible,.t3f-plus[data-open]{opacity:1}
.t3f-plus:hover,.t3f-plus[data-open]{background:var(--accent);color:var(--foreground, var(--sidebar-foreground))}
.t3f-plus:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3f-heading:hover:has(.t3f-plus:not([hidden],:disabled)) .n,.t3f-heading:has(.t3f-plus:focus-visible) .n,.t3f-heading:has(.t3f-plus[data-open]) .n{margin-right:26px}
.t3f-heading .n:has(~ .t3f-tail){margin-right:0 !important}
.t3f-pick{position:fixed;z-index:2147483646;box-sizing:border-box;min-width:160px;max-width:280px;padding:4px;display:flex;flex-direction:column;gap:1px;border:1px solid color-mix(in srgb, var(--sidebar-foreground) 12%, transparent);border-radius:10px;background:var(--popover, var(--sidebar));color:var(--popover-foreground, var(--sidebar-foreground));box-shadow:0 10px 28px rgba(0,0,0,.45);font-size:13px;line-height:18px}
.t3f-pick .hd{padding:4px 8px 2px;font-size:12px;color:var(--sidebar-muted-foreground)}
.t3f-pick .it{padding:5px 8px;border-radius:6px;cursor:pointer;outline:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.t3f-pick .it:focus,.t3f-pick .it:hover{background:var(--accent);color:var(--foreground, var(--sidebar-foreground))}
.t3f-home.folded .t3f-hh > svg.hcv{transform:rotate(-90deg)}
.t3f-home.folded .t3f-hrows,.t3f-home.folded .t3f-section-draft{display:none}
.t3f-section-draft{display:flex;align-items:center;width:100%;box-sizing:border-box;gap:10px;height:36px;padding:0 10px 0 36px;color:var(--sidebar-foreground);font-size:14px;border-radius:6px;cursor:pointer}
.t3f-section-draft::after{content:"Draft";margin-left:auto;font-size:12px;color:var(--muted-foreground)}
.t3f-section-draft:hover{background:var(--sidebar-row-hover)}
.t3f-section-draft[aria-current]{background:var(--sidebar-row-active);font-weight:500}
.t3f-hrows{display:flex;flex-direction:column;gap:1px;margin-top:1px}
.t3f-hr{position:relative;display:flex;align-items:center;gap:10px;height:36px;padding:0 10px 0 calc(36px + var(--d,0) * 20px);border-radius:6px;cursor:pointer;user-select:none;outline:none;font-size:14px;line-height:20px;color:color-mix(in srgb, var(--sidebar-foreground) 75%, transparent)}
.t3f-hr:hover,.t3f-hr:focus-visible{background:var(--sidebar-row-hover);color:var(--sidebar-foreground)}
.t3f-hr.on{color:var(--sidebar-foreground);font-weight:500;background:var(--sidebar-row-active)}
[data-slot="menu-positioner"][data-t3f-anchor][data-anchor-hidden]{opacity:1 !important;pointer-events:auto !important}
.t3f-hr .t{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.t3f-hr.kids{padding-right:30px}
.t3f-hr.kids .t3f-acts,.t3f-hr.kids .t3f-lone{margin-right:0}
.t3f-hr.kids.shut{padding-right:48px}
.t3f-disc{all:unset;box-sizing:border-box;position:absolute;right:4px;top:50%;height:24px;margin-top:-12px;padding:0 6px 0 3px;display:inline-flex;align-items:center;gap:8px;border-radius:var(--control-radius, 8px);cursor:pointer}
.t3f-disc:focus-visible{outline:2px solid var(--ring);outline-offset:-2px}
.t3f-hr .cv,.t3f-caret,.t3s-disc::after,.t3s-inactive::after,.t3ph-toggle::after,.t3ph-more::after,.t3f-more::after,
li[data-t3f-kids] > [data-sidebar-row]::after{content:"";display:block;flex:none;width:12px;height:12px;background:var(--sidebar-muted-foreground, currentColor);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E") center/contain no-repeat;transition:transform .15s}
.t3f-hr .cv{position:relative}
:is(.t3s-disc,.t3s-inactive,.t3ph-toggle,.t3ph-more,.t3f-more)[aria-expanded=false]::after,
.t3s-archive-toggle[aria-expanded=false] > .t3f-caret,
.t3f-hr .cv.shut{transform:rotate(-90deg)}
.t3f-hr .cn{font-size:11px;line-height:1;font-variant-numeric:tabular-nums;color:var(--sidebar-muted-foreground, currentColor);pointer-events:none}
.t3f-hr::before,.t3s-member::before,.t3w-list button::before{content:"";position:absolute;inset:-2px 0 -1px 0;pointer-events:none;background-image:var(--t3f-bg,none);background-position:var(--t3f-bp,0 0);background-size:var(--t3f-w,1px) 100%;background-repeat:no-repeat}
.t3f-hr[data-d]::after,.t3s-member::after,.t3w-list button::after{content:"";position:absolute;pointer-events:none;left:var(--t3f-ex);top:-2px;width:12px;height:calc(50% + 2px);box-sizing:border-box;border-left:var(--t3f-w,1px) solid var(--t3f-c);border-bottom:var(--t3f-w,1px) solid var(--t3f-c);border-bottom-left-radius:6px}
span[data-t3f-count]{font-size:0 !important}
span[data-t3f-count]::after{content:attr(data-t3f-count);font-size:var(--t3f-fs,12px)}
span[data-t3f-count="0"]{display:none}
span[data-t3f-status]::after{content:" · " attr(data-t3f-status);font-weight:400;font-size:12px;color:var(--sidebar-muted-foreground, currentColor)}
span[data-t3f-status="Working"]::after,span[data-t3f-status="Goal"]::after,span[data-t3f-status="Setting up"]::after{animation:t3f-pulse 1.6s ease-in-out infinite}
@keyframes t3f-pulse{50%{opacity:.45}}
li[data-t3f-kids] > [data-sidebar-row]{padding-inline-end:30px !important}
li[data-t3f-kids][data-t3f-shut] > [data-sidebar-row]{padding-inline-end:48px !important}
li[data-t3f-kids] > [data-sidebar-row]::after{position:absolute;right:10px;top:50%;margin-top:-6px;z-index:3;cursor:pointer}
li[data-t3f-kids][data-t3f-shut] > [data-sidebar-row]::after{transform:rotate(-90deg)}
li[data-t3f-kids][data-t3f-shut] > [data-sidebar-row]::before{content:var(--t3f-n);position:absolute;right:30px;top:50%;transform:translateY(-50%);font-size:11px;line-height:1;font-variant-numeric:tabular-nums;color:var(--sidebar-muted-foreground, currentColor);pointer-events:none;z-index:3}
.t3f-att{display:inline-flex;align-items:center;gap:4px;flex:none}
.t3f-ring,li[data-t3f-in] > [data-sidebar-row] span.ml-auto::after{width:6px;height:6px;box-sizing:border-box;border-radius:9999px;border:1px solid var(--sidebar-foreground)}
li[data-t3f-in] > [data-sidebar-row] span.ml-auto::after{content:"";display:inline-block;flex:none;align-self:center;vertical-align:middle;margin-left:6px}
li[data-t3f-att] > [data-sidebar-row] span.ml-auto::before{content:"";display:inline-block;flex:none;align-self:center;vertical-align:middle;width:6px;height:6px;margin-right:6px;border-radius:9999px;background:var(--t3f-att)}
li[data-t3f-att="attention"]{--t3f-att:var(--color-warning, var(--warning, #E5A50A))}
li[data-t3f-att="failed"]{--t3f-att:var(--color-error, var(--error, #E5484D))}
li[data-t3f-att="unread"]{--t3f-att:var(--color-success, var(--success, #3FA96B))}
li[data-t3f-att="working"]{--t3f-att:var(--color-info, var(--info, #4C8DFF))}
html.t3s-split li[data-thread-item][data-t3f-cur] [data-sidebar-row] span[dir]{font-weight:500 !important}
html.t3s-split li[data-thread-item][data-t3f-cur] [data-sidebar-row]:not(:hover):not(:focus-visible) span[dir]{color:var(--sidebar-foreground) !important}
`;
