/** Styles for the custom-mode panel. It shares nothing with the page it floats over. */
export const panelCss = `
:host{all:initial!important;position:fixed!important;inset:0 auto auto 0!important;width:0!important;height:0!important;overflow:visible!important;margin:0!important;padding:0!important;border:0!important;background:none!important;z-index:2147483647!important;display:block!important;visibility:visible!important;opacity:1!important;transform:none!important;filter:none!important}
.root{--bg:#fff;--soft:#f1f2f7;--line:#dde1ea;--text:#151821;--muted:#5d6475;--accent:#3a55d6;--on:#fff;--bad:#b3243a;color-scheme:light;font:13px/1.4 system-ui,sans-serif;color:var(--text)}
@media(prefers-color-scheme:dark){.root{--bg:#171a22;--soft:#22262f;--line:#333947;--text:#eef0f5;--muted:#a2a9ba;--accent:#8ea7ff;--on:#0d1020;--bad:#ff9aa6;color-scheme:dark}}
*{box-sizing:border-box}[hidden]{display:none!important}
button,input,select{font:inherit;color:inherit}button{cursor:pointer}
:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.panel,.bubble{position:fixed;background:var(--bg);border:1px solid var(--line);box-shadow:0 12px 40px rgb(0 0 0/.28)}
.panel{width:332px;max-width:calc(100vw - 16px);max-height:min(620px,calc(100vh - 16px));border-radius:14px;display:flex;flex-direction:column;overflow:hidden}
.bubble{width:44px;height:44px;border-radius:22px;padding:0;display:grid;place-items:center}
.mark{width:20px;height:20px;border-radius:6px;border:2px solid var(--text)}
header{display:flex;align-items:center;gap:8px;padding:10px 8px 10px 14px;cursor:grab;touch-action:none;user-select:none}
header:active{cursor:grabbing}header strong{flex:1;font-weight:600}
.icon{border:0;background:none;width:32px;height:32px;border-radius:8px;font-size:16px;line-height:1}.icon:hover{background:var(--soft)}.icon:disabled{opacity:.4;cursor:default}
nav{display:flex;gap:2px;margin:0 14px 10px;padding:2px;background:var(--soft);border-radius:9px}
nav button,.seg button{flex:1;border:0;background:none;border-radius:7px;padding:6px;color:var(--muted)}
nav button[aria-selected=true],.seg button[aria-pressed=true]{background:var(--bg);color:var(--text)}
.seg{display:flex;background:var(--soft);border-radius:9px;padding:2px;flex:none;width:130px}
main:has(.fb){overflow:hidden;height:420px}main{overflow:auto;padding:0 14px 12px;display:flex;flex-direction:column;gap:8px;overscroll-behavior:contain}
.row{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:32px}
.row>span{flex:1}.row>span.note{flex:none}
select,input[type=text]{width:160px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--soft)}
.wide select,.wide input[type=text]{width:100%}
input[type=color]{width:34px;height:28px;padding:0;border:1px solid var(--line);border-radius:7px;background:none;cursor:pointer}
input.hex{width:84px;font-family:ui-monospace,monospace}
input[type=range]{width:160px;accent-color:var(--accent)}
.btn{border:1px solid var(--line);background:var(--soft);border-radius:8px;padding:7px 10px}
.primary{background:var(--accent);border-color:var(--accent);color:var(--on)}
.btn:disabled{opacity:.5;cursor:default}
.pick{border:0;border-radius:8px;padding:6px 10px;background:var(--soft);white-space:nowrap}.pick[aria-pressed=true]{background:var(--accent);color:var(--on)}
.pick-box{position:fixed;pointer-events:none;outline:2px solid #4f7cff;background:rgb(79 124 255/.16);border-radius:2px}
.pick-box span{position:absolute;left:-2px;bottom:100%;margin-bottom:4px;padding:2px 6px;border-radius:4px;background:#2348c9;color:#fff;font:11px/1.4 ui-monospace,monospace;white-space:pre}.pick-box span.below{bottom:auto;top:100%;margin:4px 0 0}
h2{margin:10px 0 0;font-size:13px;font-weight:600}
.at{margin-left:-8px}.name{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.source{display:flex;align-items:center;gap:8px;min-height:40px}.source>span{flex:1;min-width:0;display:flex;flex-direction:column}.source b,.rule b{font-weight:500}.source small,.rule small{color:var(--muted);font-size:12px}
.chip{flex:none;width:20px;height:20px;border-radius:6px;box-shadow:inset 0 0 0 1px var(--line)}
.num{width:72px;padding:6px 8px;border:1px solid var(--line);border-radius:8px;background:var(--soft)}.row>.unit{flex:none;display:flex;gap:6px;align-items:center;color:var(--muted)}
.css{margin:4px 0 0;padding:10px;border-radius:8px;background:var(--soft);font:11px/1.5 ui-monospace,monospace;white-space:pre-wrap;overflow-wrap:anywhere;flex:none}
.rule{flex:1;min-width:0;border:0;background:none;border-radius:8px;padding:6px 8px;margin-left:-8px;text-align:left;display:flex;flex-direction:column}.rule:hover{background:var(--soft)}.rule b{font-family:ui-monospace,monospace;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.note{margin:0;color:var(--muted);font-size:12px}.bad{color:var(--bad)}
footer{border-top:1px solid var(--line);padding:10px 14px;display:flex;flex-direction:column;gap:8px}
footer .btn{flex:none}label.check{display:flex;gap:8px;align-items:center}
.conflict{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.conflict span{flex-basis:100%}
`;
