/* ==========================================
   Southbound — the phone in the Get the App video

   Not a video file: the screens are drawn in HTML and played on a
   timeline (js/installWalkthrough.js), so they stay sharp, load fast
   and change when iOS does. Lives in a shadow root with its own
   stylesheet. The iOS 27 screens follow a real recording, minus
   anyone's contacts; grey bars on iOS 26 are items nobody confirmed.
========================================== */

const ICO={
 dots:'<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/></svg>',
 share:'<svg viewBox="0 0 24 24"><path d="M12 3v12"/><path d="M8 7l4-4 4 4"/><path d="M7 10H5.5a1 1 0 0 0-1 1v8.5a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1H17"/></svg>',
 plus:'<svg viewBox="0 0 24 24"><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M12 8v8M8 12h8"/></svg>',
 box:'<svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="16" rx="3"/></svg>',
 dl:'<svg viewBox="0 0 24 24"><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M12 8v6M9.5 11.5L12 14l2.5-2.5"/></svg>',
 lock:'<svg viewBox="0 0 24 24"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>',
 back:'<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>'
};
const PAGE = p =>`<div class="webbg"></div><img class="shotpg" src="images/install/page-${p}.webp" alt="">`;
ICO.lines='<svg viewBox="0 0 24 24"><path d="M5 7h14M5 12h14M5 17h9"/></svg>';
const GB=w=>`<div><span class="gi"></span><span class="gb" style="width:${w}px"></span></div>`;
const wires=(n,cols,x0,y0,dx,dy,skip)=>{let h="";for(let i=0;i<n;i++){const x=x0+(i%cols)*dx,y=y0+Math.floor(i/cols)*dy;h+= i===skip?`<div class="ic sb" style="left:${x}px;top:${y}px"><i><img src="icons/apple-touch-icon.png" alt=""></i><span>Southbound</span></div>`:`<div class="ic" style="left:${x}px;top:${y}px;--c:${HUE[(i*5+2)%8]}"><i></i><u></u></div>`}return h};
const HUE=["#e9edf0","#4fa3e0","#f0b24a","#6bbf73","#e57368","#8d86d8","#3f4a55","#58b7b0"];
const RI={"share": "<path d=\"M12 15V3.5M8.5 7L12 3.5 15.5 7\"/><path d=\"M8.5 10H6.5A1.5 1.5 0 0 0 5 11.5v7A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5h-2\"/>", "mark": "<path d=\"M7 4.5A1.5 1.5 0 0 1 8.5 3h7A1.5 1.5 0 0 1 17 4.5V21l-5-4.5L7 21z\"/>", "bookp": "<path d=\"M12 7c-2-1.8-5-2-8-1.5v12c3-.5 6-.3 8 1.5M12 7c2-1.8 5-2 8-1.5V12M12 7v12\"/><circle cx=\"19\" cy=\"18\" r=\"3.6\" fill=\"currentColor\"/><path d=\"M19 16.3v3.4M17.3 18h3.4\" stroke=\"#b5bac4\"/>", "book": "<path d=\"M12 6.5c-2.2-1.8-5.5-2-9-1.5v13c3.5-.5 6.8-.3 9 1.5 2.2-1.8 5.5-2 9-1.5V5c-3.5-.5-6.8-.3-9 1.5zM12 6.5v13\"/>", "find": "<path d=\"M18 11V4.5A1.5 1.5 0 0 0 16.5 3h-9A1.5 1.5 0 0 0 6 4.5v15A1.5 1.5 0 0 0 7.5 21H12M9 7h6M9 10.5h4\"/><circle cx=\"15.5\" cy=\"16\" r=\"3\"/><path d=\"M17.7 18.2L20 20.5\"/>", "zoom": "<circle cx=\"11\" cy=\"11\" r=\"7\"/><path d=\"M16 16l5 5M11 8v6M8 11h6\"/>", "play": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M10 8.5v7l5.5-3.5z\" fill=\"currentColor\"/>", "hide": "<path d=\"M2.5 12C5 8 8.5 6.5 12 6.5S19 8 21.5 12C19 16 15.5 17.5 12 17.5S5 16 2.5 12z\"/><circle cx=\"12\" cy=\"12\" r=\"2.8\" fill=\"currentColor\"/><path d=\"M4.5 4.5l15 15\"/>", "ext": "<path d=\"M4 7h12v3.5a2 2 0 1 1 0 4V18H4v-3.5a2 2 0 1 0 0-4z\"/>", "tab": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"3\"/><path d=\"M9 15l6-6M10.5 9H15v4.5\"/>", "shield": "<path d=\"M12 3l7 2.5V12c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V5.5z\"/><path d=\"M12 3v18c-4-1.5-7-4.5-7-9V5.5z\" fill=\"currentColor\"/>", "ch": "<path d=\"M9 5l7 7-7 7\"/>", "copy": "<path d=\"M9 7V4.5A1.5 1.5 0 0 1 10.5 3H15l4 4v8.5a1.5 1.5 0 0 1-1.5 1.5H15M15 3v4h4\"/><path d=\"M5 8.5A1.5 1.5 0 0 1 6.5 7H11l4 4v8.5a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 5 19.5zM11 7v4h4\"/>", "glasses": "<circle cx=\"6\" cy=\"12.5\" r=\"3.7\"/><circle cx=\"18\" cy=\"12.5\" r=\"3.7\"/><path d=\"M9.7 12c1.3-1.2 3.3-1.2 4.6 0\"/>", "down": "<path d=\"M5 9l7 6.5L19 9\"/>", "up": "<path d=\"M5 15l7-6.5L19 15\"/>", "star": "<path d=\"M12 3.5l2.5 5.7 6.2.6-4.7 4.1 1.4 6.1L12 16.8 6.6 20 8 13.9 3.3 9.8l6.2-.6z\"/>", "note": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14.5\" rx=\"2.5\"/><path d=\"M3.5 7h17\" stroke-width=\"3\"/><path d=\"M7.5 15.5c1-4 1.8-4 2-1.5.3-2.5 1.5-2.5 1.7 0 .3-1.5 1.5-2 2 0 .3 1.3 1.5 1.3 3 .5\"/>", "plus": "<rect x=\"4\" y=\"4\" width=\"16\" height=\"16\" rx=\"4\"/><path d=\"M12 8v8M8 12h8\"/>", "pen": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M8.5 17L12 7.5l3.5 9.5M10 13.5h4\"/>", "printer": "<path d=\"M7 9V4h10v5M7 16H4.5v-5.5A1.5 1.5 0 0 1 6 9h12a1.5 1.5 0 0 1 1.5 1.5V16H17M7 13.5h10V20H7z\"/>", "x": "<path d=\"M6 6l12 12M18 6L6 18\"/>", "lines": "<path d=\"M5 7h14M5 12h14M5 17h9\"/>", "back": "<path d=\"M15 5l-7 7 7 7\"/>", "reload": "<path d=\"M18.5 8.5A7.5 7.5 0 1 0 19.5 13M19 4v5h-5\"/>", "tabs": "<rect x=\"3.5\" y=\"3.5\" width=\"12\" height=\"12\" rx=\"3\"/><path d=\"M8.5 18.5a2.5 2.5 0 0 0 2.5 2h7a2.5 2.5 0 0 0 2.5-2.5v-7a2.5 2.5 0 0 0-2-2.5\"/>", "dots": "<path d=\"M5.5 12h.01M12 12h.01M18.5 12h.01\" stroke-width=\"3.4\"/>", "air": "<circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"M8 16a5.5 5.5 0 1 1 8 0M5.5 18.5a9 9 0 1 1 13 0\"/>", "msg": "<path d=\"M12 4.5c5 0 9 3 9 7s-4 7-9 7c-1 0-2-.1-3-.4L5 20l.8-3.3C4 15.5 3 13.6 3 11.5c0-4 4-7 9-7z\" fill=\"currentColor\" stroke=\"none\"/>", "mail": "<rect x=\"3\" y=\"5.5\" width=\"18\" height=\"13\" rx=\"2.5\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M4 7l8 6.5L20 7\" stroke=\"#2f8df5\"/>", "memo": "<path d=\"M3 11h18M3 15.5h18\" stroke=\"#c9c9cc\"/>", "person": "<circle cx=\"12\" cy=\"9\" r=\"4\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M4 21c0-5 3.5-7 8-7s8 2 8 7z\" fill=\"currentColor\" stroke=\"none\"/>"};
const I=(n,c="")=>`<svg viewBox="0 0 24 24"${c?` class="${c}"`:""}>${RI[n]}</svg>`;
const mrow=(y,n,t,o="",two="")=>`<div class="r" ${o} style="top:${y-440}px">${I(n)}<span>${t}</span>${two}</div>`;
const mbar=(y,w)=>`<div class="r" style="top:${y-440}px"><span class="gi"></span><span class="gb" style="width:${w}px"></span></div>`;
const col=(c,x,y,h)=>`<div class="ncol ${c}" style="left:${x-65}px;top:${y}px">${h}</div>`;
const X4=[88,218,347,477];
const key=(x,y,w,t,st="")=>`<b style="left:${x}px;top:${y}px;width:${w}px;${st}">${t}</b>`;
const KB=()=>{let h='<span class="a" style="left:18px;top:22px">“Southbound”</span><span class="a" style="left:219px;top:22px">Southbounds</span>';
 [["qwertyuiop",10,79],["asdfghjkl",39,161],["zxcvbnm",97.5,243]].forEach(([r,x,y])=>[...r].forEach((k,i)=>h+=key(x+i*58.2,y,48,k)));
 const i=n=>`<svg viewBox="0 0 24 24" style="font-size:34px">${n}</svg>`;
 h+=key(10,243,66,i('<path d="M12 4l8 8h-4v7H8v-7H4z"/>'))+key(516,243,66,i('<path d="M8 6h12v12H8l-5-6zM11.500 9.500l5 5M16.500 9.500l-5 5"/>'));
 return h+key(10,324,136,"123","font-size:25px")+key(155,324,281,"")+key(446,324,136,i('<path d="M5 13l4.500 5L19 6"/>'),"background:#007aff;color:#fff")+`<span class="a" style="left:44px;top:416px;font-size:42px">${i('<circle cx="12" cy="12" r="9"/><path d="M7.500 13.500c1 3.500 8 3.500 9 0zM9 9v1M15 9v1"/>')}</span><span class="a" style="left:508px;top:416px;font-size:42px">${i('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M6 11.500c0 8 12 8 12 0M12 18v3"/>')}</span>`};
const iphone = v =>{const n=v===27;return `<div class="dev ios v${v}" data-s="page">
 <div class="status"><span>9:41</span><span class="r"><svg viewBox="0 0 24 24" style="stroke-width:2.6"><path d="M4 18v-3M9 18v-6M14 18V9M19 18V6"/></svg><svg viewBox="0 0 24 24"><path d="M3 9a13 13 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9.5 16a4.5 4.5 0 0 1 5 0"/></svg><span class="batt"></span></span></div><div class="island"></div>
 ${PAGE("ios")}<div class="dim"></div>
 <div class="nat">
 <div class="nbar"><span style="left:52px;width:73px;color:#6b7280">${I("back")}</span>
  <span class="npill">${n?`<span class="a" data-t="start" style="left:5px;top:5px;width:66px;height:63px;display:grid;place-items:center;font-size:36px">${I("lines")}</span>`:""}<span class="u">southboundcoaching.com</span><span class="a" style="right:14px;top:16px;font-size:38px;line-height:0">${I("reload")}</span></span>
  ${n?`<span style="left:468px;width:73px">${I("tabs")}</span>`:`<span style="left:468px;width:73px" data-t="start">${I("dots")}</span>`}</div>
 <div class="nmenu glass">${n?mrow(487,"share","Share",'data-t="mshare"')+mrow(551,"mark","Add to Bookmarks")+mrow(615,"bookp","Add Bookmark to...")+'<hr style="top:222px">'+mrow(710,"find","Find on Page")+mrow(774,"zoom","Page Zoom")+mrow(838,"play","Play All Animations")+mrow(916,"hide","Hide Distracting<br>Items")+'<hr style="top:539px">'+mrow(1027,"ext","Manage Extensions")+'<hr style="top:635px">'+mrow(1123,"tab","Tab Actions","",I("ch","ch"))+mrow(1187,"shield","Privacy &amp; Security","",I("ch","ch")):mbar(497,150)+mbar(561,200)+mrow(640,"share","Share",'data-t="mshare"')+[720,784,848,912,976,1040,1104,1168].map((y,i)=>mbar(y,[180,130,210,160,190,120,170,140][i])).join("")}</div>
 <div class="nshare glass"><div class="nin">
  <img class="a" src="images/install/share-thumb.webp" alt="" style="left:38px;top:34px;width:98px;height:98px;border-radius:22px">
  <b class="a" style="left:158px;top:34px;font-size:23.5px;font-weight:600;white-space:nowrap;width:306px;overflow:hidden;text-overflow:ellipsis">Get Southbound | Install on Your Phone</b>
  <span class="a" style="left:158px;top:64px;color:#0009;font-size:23px">southboundcoaching.com</span>
  <span class="a" style="left:158px;top:109px;height:54px;width:139px;border-radius:27px;background:#ffffff73;display:flex;align-items:center;justify-content:center;gap:4px;font-size:23.5px">Options <span style="font-size:22px;line-height:0">${I("ch")}</span></span>
  <hr style="top:188px">${X4.map(x=>col("pp2",x,212,`<i>${I("person")}</i><span class="gb"></span>`)).join("")}
  <hr style="top:393px">${[["AirDrop","air","#fff","#2f8df5"],["Messages","msg","linear-gradient(#62e069,#2dc13c)","#fff"],["Mail","mail","linear-gradient(#55b5fb,#2077f0)","#fff"],["Notes","memo","linear-gradient(#fbd34c 0 24%,#fff 24%)","#aaa"]].map((a,i)=>col("ap",X4[i],417,`<i style="background:${a[2]};color:${a[3]}">${I(a[1])}</i>${a[0]}`)).join("")}
  <hr style="top:576px">${[["Copy","copy"],["Add to<br>Bookmarks","mark"],["Add to<br>Reading List","glasses"]].map((a,i)=>col("ac",X4[i],601,`<i>${I(a[1])}</i>${a[0]}`)).join("")}${col("ac",477,601,`<i data-t="viewmore"><span class="vmore">${I("down")}</span><span class="vless">${I("up")}</span></i><span class="vmore">View More</span><span class="vless">View Less</span>`)}
  <div class="nlist" style="top:802px"><div>${I("book")} Add Bookmark to...</div><div>${I("star")} Add to Favorites</div><div>${I("note")} Add to Quick Note</div><div>${I("find")} Find on Page</div><div data-t="a2hs">${I("plus")} Add to Home Screen</div></div>
  </div><span class="nx">${I("x")}</span></div>
 <div class="nadd"><span class="a" style="left:23px;top:23px;width:68px;height:68px;border-radius:50%;background:#fff;box-shadow:inset 0 0 0 1px #0001;display:grid;place-items:center;font-size:42px">${I("x")}</span>
  <b class="a" style="left:0;right:0;top:43px;text-align:center;font-weight:600">Add to Home Screen</b>
  <b class="a" data-t="addbtn" style="left:470px;top:23px;width:98px;height:68px;border-radius:34px;background:#007aff;color:#fff;display:grid;place-items:center;font-weight:600">Add</b>
  <div class="w" style="top:133px;height:146px"><img class="a" src="icons/apple-touch-icon.png" alt="" style="left:23px;top:28px;width:91px;height:91px;border-radius:21px"><span class="a" style="left:137px;top:19px">Southbound</span><span class="a" style="right:22px;top:21px;width:27px;height:27px;border-radius:50%;background:#b9b9be;color:#fff;display:grid;place-items:center;font-size:20px">${I("x")}</span><span class="a" style="left:137px;right:0;top:66px;height:1.5px;background:#0000001c"></span><span class="a" style="left:137px;top:92px;color:#b9b9be;width:434px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">https://southboundcoaching.com/index.html</span></div>
  <div class="w" data-t="webapp" style="top:333px;height:78px"><span class="a" style="left:25px;top:24px">Open as Web App</span><span class="a" style="left:472px;top:18px;width:96px;height:42px;border-radius:21px;background:#34c759"><span class="a" style="right:3px;top:3px;width:57px;height:36px;border-radius:18px;background:#fff"></span></span></div>
  <span class="a" style="left:25px;top:424px;width:520px;font-size:20px;line-height:24px;color:#85858b;letter-spacing:0">An icon will be added to your Home Screen so you can quickly access this website.</span>
  <div class="nkb">${KB()}</div></div>
 </div>
 <div class="home"><div class="wall"></div>${wires(16,4,18,70,70,92,15)}<div class="isrch">Search</div><div class="idock"></div>${[0,1,2,3].map(k=>`<div class="ic" style="left:${18+k*70}px;top:574px;--c:${HUE[k+1]}"><i></i></div>`).join("")}</div>
 <div class="launch" style="--ox:255px;--oy:373px"><img src="brand/southbound-logo.svg" alt=""></div>
 <div class="hind"></div><div class="ring"></div><div class="tapdot"></div></div>`};
ICO.find='<svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="6"/><path d="M16 16l4 4"/></svg>';
const android = () => `<div class="dev android" data-s="page">
 <div class="status"><span>9:41</span><span class="r"><svg viewBox="0 0 24 24"><path d="M3 9a13 13 0 0 1 18 0M6 12.5a9 9 0 0 1 12 0M9.5 16a4.5 4.5 0 0 1 5 0"/></svg><span class="batt"></span></span></div>
 <div class="cbar"><span class="p">${ICO.lock}southboundcoaching.com</span><span class="t">1</span><span class="k" data-t="kebab"><svg viewBox="0 0 24 24" style="fill:currentColor;stroke:none"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg></span></div>
 ${PAGE("android")}
 <div class="dim"></div>
 <div class="cmenu"><div>New tab</div><div>New Incognito tab</div><div>History</div><div>Downloads</div><div>Bookmarks</div><div>Share…</div><div data-t="inst">Install app</div><div>Desktop site</div><div>Settings</div></div>
 <div class="cdlg"><h4>Install app</h4><div class="row"><img src="brand/sb-tile.svg" alt=""><div><b>Southbound</b><small>southboundcoaching.com</small></div></div><div class="btns"><span>Cancel</span><span class="go" data-t="instbtn">Install</span></div></div>
 <div class="home"><div class="wall"></div>${wires(12,4,18,56,66,92,5)}<div class="ic" style="left:18px;top:476px"><i></i></div><div class="ic" style="left:84px;top:476px"><i></i></div><div class="ic" style="left:150px;top:476px"><i></i></div><div class="ic" style="left:216px;top:476px"><i></i></div><div class="srch">Search</div></div>
 <div class="launch" style="--ox:111px;--oy:175px"><img src="brand/southbound-logo.svg" alt=""></div>
 <div class="navp"></div><div class="ring"></div><div class="tapdot"></div></div>`;

const SCREENS = { ios27: () => iphone(27), ios26: () => iphone(26), android };
const TAP = .35; // a tap shows this long before the screen answers

/** Draws the phone in `host`. render(walk, time) shows that moment. */
export function createPhone(host) {
    const root = host.attachShadow({ mode: "open" });
    root.innerHTML = `<link rel="stylesheet" href="css/installPhone.css"><div class="scale" style="visibility:hidden"><div class="frame"></div></div>`;
    const scale = root.querySelector(".scale");
    const frame = root.querySelector(".frame");
    root.querySelector("link").addEventListener("load", () => { scale.style.visibility = ""; });
    let dev, dot, ring, k = 1, tapped = -1;

    function at(name) {
        const d = dev.getBoundingClientRect();
        const r = dev.querySelector(`[data-t="${name}"]`).getBoundingClientRect();
        return { x: (r.left - d.left) / k, y: (r.top - d.top) / k, w: r.width / k, h: r.height / k };
    }

    return {
        size(value) {
            k = value;
            host.style.width = `${316 * k}px`;
            host.style.height = `${666 * k}px`;
            scale.style.transform = `scale(${k})`;
        },
        load(name) {
            frame.innerHTML = SCREENS[name]();
            dev = frame.querySelector(".dev");
            dot = frame.querySelector(".tapdot");
            ring = frame.querySelector(".ring");
            dev.querySelector(".ic.sb i").dataset.t = "homeic";
            tapped = -1;
        },
        render(scenes, index, time) {
            const scene = scenes[index];
            const next = scenes[index + 1];
            if (dev.dataset.s !== scene.screen) dev.dataset.s = scene.screen;

            // A gold ring on the next thing to tap, once the screen has settled.
            const settled = time - scene.t - (scene.tap ? TAP : 0) > .8;
            const ringOn = !!next && settled;
            if (ringOn) {
                const r = at(next.tap);
                ring.style.cssText = `left:${r.x - 3}px;top:${r.y - 3}px;width:${r.w + 6}px;height:${r.h + 6}px;border-radius:${Math.min(26, r.h / 2 + 3)}px`;
            }
            ring.classList.toggle("on", ringOn);

            const tap = scenes.findIndex(s => s.tap && time >= s.t && time < s.t + .9);
            if (tap !== tapped) {
                tapped = tap;
                dot.classList.remove("go");
                // Jumped into the middle of a tap: the button may be gone already.
                if (tap > 0 && time < scenes[tap].t + TAP) {
                    const r = at(scenes[tap].tap);
                    dot.style.left = `${r.x + r.w / 2}px`;
                    dot.style.top = `${r.y + r.h / 2}px`;
                    void dot.offsetWidth;
                    dot.classList.add("go");
                }
            }
        }
    };
}
