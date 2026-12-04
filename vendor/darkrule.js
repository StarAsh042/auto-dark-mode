let darkModeRule=function(){let e=`
amazon.com

INVERT
#navbar
#nav-subnav
#navFooter
.dv-storefront-page
.av-hero-background-size
.av-detail-bottom-bar
.webPlayerContainer
.avu-content
.avu-section-alt
.av-badges
.controlsOverlayTopRight
.pausedOverlay
.nav-flyout

NO INVERT
.DigitalVideoWebNodeLists_Item__itemImage
.av-hero-background
.avu-content img
.dv-tile img
video

CSS
#nav-flyout-ewc {
    margin-right: -220px;
}

================================

aws.amazon.com

INVERT
.m-nav-header
.m-nav-panel-wrapper

================================

baike.baidu.com

INVERT
.formula

================================

bilibili.com

INVERT
bwp-video
.bilibili-player-video-control-wrap
.web-player-controller-wrap
.bpx-player-control-wrap
.web-player-danmaku
.bpx-player-top-wrap
.player-limit-mask
.img-icon
.qrcode-img img
.qrcode-footer
.bili-video-card__stats
.bili-movie-card__stats
.bili-live-card__stats
.bili-bangumi-card__stats

NO INVERT
.bilibili-player-video-progress-detail-cut-img
.squirtle-progress-cut-img

REMOVE BG
.bpx-player-video-area
.container_player
.bilibili-player-video-wrap

CSS
.nav-link .nav-link-ul .nav-link-item .link, .nav-user-center .user-con .item .name { color: #212121; !important; }

================================

cloud.tencent.com

INVERT
.clg-head
.qc-header-nav
.aside

================================

dash.cloudflare.com

NO INVERT
.c_bt > div:nth-child(1) > svg:nth-child(1)
.c_k

================================

developer.chrome.com

CSS
mark, pre b {
    background-color: #fe7 !important;
}

================================

developer.mozilla.org

INVERT
#nav-footer
.highlight-span
.readOnlyInline
#nav-sec
#toc
.socialaccount-providers
.toggle-container .current

================================

disqus.com/embed/

INVERT
body.dark

NO INVERT
body.dark *

================================

docs.google.com

INVERT
.jfk-palette-colorswatch
[aria-label^="Google Account"]
div[title="Profile"]
.kix-embeddedobject-image

================================

docs.microsoft.com

NO INVERT
.theme-dark
.theme_night

================================

docs.unity3d.com

INVERT
.header
.navbar-inverse

================================

douyu.com

INVERT
aside

================================

drive.google.com

INVERT
[aria-label^="Showing viewer"] > [aria-label^="Displaying"]
[aria-label^="Showing viewer"] > [role="toolbar"]
[aria-label^="Showing viewer"] [role="button"][data-tooltip="Previous"]
[aria-label^="Showing viewer"] [role="button"][data-tooltip="Next"]
[aria-label^="Showing viewer"] [aria-label^="Page"]
[aria-label^="Showing viewer"] [aria-label^="Page"] + div
[aria-label^="No preview available"]
[aria-label^="No preview available"] ~ div
[aria-label^="There was a problem previewing"]
[aria-label^="There was a problem previewing"] ~ div
[aria-label^="Google Account"]
div[title="Profile"]

================================

duckduckgo.com

INVERT
html:not(.dark-bg) #logo_homepage_link
html:not(.dark-bg) span.header__logo.js-logo-ddg

NO INVERT
html.dark-bg
html.dark-bg *

================================

ebay.*

INVERT
body[style*="background-image: url"] img
body[style*="background-image: url"] video
body[style*="background-image: url"] [style*="background-image: url"]

NO INVERT
body[style*="background-image: url"]

================================

electronics-tutorials.ws

REMOVE BG
img

================================

electronjs.org

INVERT
header
.jumbotron-home
.highlight-dark

================================

facebook.com

INVERT
._3ixn
._2teu
.userContentWrapper canvas
._4lqu
._4lqt
._24ws
._1z0-
._19eb
._5rpb
._5rpu
._3t54
._1-h1
._3pit
._5asn
._1e8c
._2b-0
._2w_u
._4who
._4g9v
._3s6x
._5b-_
._2r86
._2r84 ._62jm
._3ekx
._3uzm
._4-lv
._6m3
._2t_q
._4-lv [role="button"]
._2ph-
._39n
._3u15
.snowliftOverlay
.coverNoImage
.fbTimelineProfilePicSelector
.uiTooltipX
body.UIPage_LoggedOut #blueBarDOMInspector
body.UIPage_LoggedOut #blueBarDOMInspector .inputtext
canvas

NO INVERT
.uiStreamStory video
.inputtext

REMOVE BG
._4d3w .stageWrapper
._4lpe
.stage
.videoStage

CSS
._2s1x ._2s1y {
    background: #9BB5E8 !important;
    border-bottom-color: #92A6CA !important;
    color: black !important;
}
.uiContextualLayerParent {
    box-shadow: none !important;
}

================================

github.com

INVERT
.btn-primary
.btn-outline
.btn-danger
.jumbotron-codelines
.bg-gray-dark
.bg-gray-dark .form-group
.js-project-header
.header-logo-invertocat
.notification-indicator
.label
.label-color
.tooltipped:not(.notification-indicator)::before
.tooltipped:not(.notification-indicator)::after
.HeaderNavlink [data-ga-click*="(Logged out)"]
notification-indicator

CSS
header {
    background-color: #e3e3e3 !important;
}
.Header-link {
    color: #000 !important;
}
.markdown-body img {
    background-color: transparent !important;
}
.Header .header-search-wrapper {
    background-color: rgba(0, 0, 0, 0.125) !important;
}
.js-selected-navigation-item {
    color: rgba(0, 0, 0, 0.75) !important;
}
header,
.HeaderNavlink,
.Header .header-search-input,
.Header .header-search-input::placeholder {
    color: rgba(0, 0, 0, 0.75) !important;
}
.Header .header-search-scope {
    border-right-color: #ccd7e1 !important;
    color: rgba(0, 0, 0, 0.75) !important;
}
.select-menu-item.navigation-focus,
.select-menu-item.navigation-focus.selected,
.select-menu-item.navigation-focus.select-menu-action,
.select-menu-item.navigation-focus .description-inline {
    background: #93c6ff !important;
    color: black !important;
}
.HeaderMenu-link,
.select-menu-item.navigation-focus > .octicon,
.select-menu-item.navigation-focus.selected > .octicon,
.select-menu-item.navigation-focus.select-menu-action > .octicon,
.select-menu-item.navigation-focus .description-inline > .octicon {
    color: black !important;
}
pre {
    background: #dbdde0!important;
}

================================

gitlab.*

INVERT
gl-emoji
.navbar
.code.dark
.code.dark .notes_holder
.code.solarized-dark
.code.solarized-dark .notes_holder
.code.monokai
.code.monokai .notes_holder
.blame-commit

NO INVERT
.ui_light .navbar

CSS
#build-trace {
    background: rgba(255, 255, 255, 0.7) !important;
}
pre code {
    color: #777777 !important;
}

================================

greasyfork.org

INVERT
header#main-header
#install-area
.new_user .actions

================================

haokan.baidu.com

INVERT
.videoinfo-text
.art-bottom
hk-controls
hk-enter
hk-start
hk-loading
hk-replay
hk-right-slide
hk-error
.extrainfo

NO INVERT
.page-left-group-menu

================================

huya.com

INVERT
.sidebar-show
.sidebar-hide
.player-ctrl-wrap
.room-wrap

================================

immutables.github.io

INVERT
.illustration
.documentation .highlight

================================

instagram.com

INVERT
._mli86
._cqw45._2pnef

CSS
[role="dialog"] {
    background-color: rgba(255, 255, 255, 0.5) !important;
}
._sxolz {
    background-color: #fff !important;
}

================================

java.com

INVERT
html #jvc0v2.bg1 .jvc0w1
html #jvc0v2.bg2 .jvc0w1
html #jvc0v2.bg3 .jvc0w1
html #jvc0v2.bg4 .jvc0w1
html #jvc0v2.bg5 .jvc0w1

================================

javarepl.com

INVERT
.terminal-content

REMOVE BG
body

================================

juejin.im

NO INVERT
.equation

================================

kubernetes.io

INVERT
section.header-hero
footer

================================

mail.live.com

INVERT
img:not([src="https://a.gfx.ms/rte_metro2.png"])
video
object
.ComposeContent

REMOVE BG
.ComposeContent

================================

matsci.org

NO INVERT
.d-header #site-logo

CSS
.category-logo.aspect-image img {
  background-color: white !important;
}

================================

nodejs.org

INVERT
#column2
footer
header

CSS
#column2.interior {
    background: #212121;
}
#column2 ul {
    background-color: #212121;
}

================================

nvidia.com

INVERT
.sub-brand-nav
.brandLink

================================

outlook.live.com

INVERT
#O365_NavHeader
span.ms-Pivot-text
span.ms-Pivot-icon
.ms-FocusZone.ms-CommandBar

================================

page.coral.qq.com

CSS
html {
    background-color: #000 !important;
}

================================

pan.baidu.com

INVERT
.EOGexf
.zbyDdwb
.kpidlgPr
.nd-disk-header__item-logo
.u-checkbox__inner
#video-wrap-outer
.module-share-header .file-name

NO INVERT
#layoutAside

CSS
.wp-disk-header,
.wp-aside-nav__main-top,
.wp-aside-nav__main-bottom {
    background: #f3f3f3 !important;
}

================================

paper.dropbox.com

INVERT
.attrcomment.attrcomment

================================

photos.google.com

INVERT
.DwJIde .QtDoYb svg

CSS
.ZSTBVb, .DwJIde .NRbSyd {
    background: white !important;
}

================================

python.org

INVERT
nav ul li > a
nav .tier-2
#site-navigation
header
.featured-news-wrapper
:not(.lang):not(#foot-logo) > img

NO INVERT
:not(.lang):not(#foot-logo) > img
#content > div > section > div

================================

quora.com

INVERT
.section_photo

================================

reactjs.org

INVERT
.gatsby-highlight
.css-mlkfzr
.css-17t02fm

================================

reddit.com/r/(homestuck|Undertale)

INVERT
#header
#header-bottom-right
#sr-header-area
.md h4

NO INVERT
#header-img

REMOVE BG
body

================================

reddit.com/r/europe

INVERT
.flair

================================

reddit.com/r/firefox

INVERT
#header
#header-bottom-right

================================

reddit.com/r/GlobalOffensive

INVERT
#header
.side

NO INVERT
#header *
.side *

CSS
#mail::before {
    display: none !important;
}

================================

reddit.com/r/grandorder

INVERT
#header
.flair

================================

reddit.com/r/Paranormal

INVERT
#header
#sr-header-area
#header-bottom-right

================================

reddit.com/r/skyrimmods

INVERT
#header
.infobar

================================

ruby.sketchup.com
rubydoc.info

INVERT
#navbar

NO INVERT
#navbar a > img
#nav

================================

script.google.com

INVERT
.docs-icon-img-container

================================

shiyanlou.com

INVERT
#display

================================

spotify.com

INVERT
img
video
embed
.hero
.header-main
.search-bar
#bg-wrap
#main

================================

tv.sohu.com

INVERT
.areaTop
#playerBar

NO INVERT
#playerBar video

================================

twitter.com

INVERT
.tcu-textEllipse--multiline
.GalleryTweet .tweet
.Gallery-media
.DashboardProfileCard-bg
.SummaryCard-content

NO INVERT
.Gallery-media *

CSS
.gallery-overlay,
#permalink-overlay {
    background: rgba(255, 255, 255, 0.7) !important;
}

================================

v.qq.com

INVERT
.site_head
.slider_nav
.poplayer_quickplay
.mod_action
.txp_player
.figure_count
#mask_layer

NO INVERT
.txp_video_container video

REMOVE BG
.container_player
.mod_player_side
.poplayer_quickplay

================================

vuejs.org

INVERT
.content
pre
h3
p

NO INVERT
img

================================

web.telegram.org

INVERT
.im_dialog_unread
.icon-message-status
.dropdown-toggle
.icon-tg-title

================================

web.whatsapp.com

INVERT
.qrcode .icon-logo

CSS
.qrcode {
    border: 8px solid black;
}

================================

wenku.baidu.com

INVERT
.search-box-wrapper.zhengxuan-wrap
.vip-header-wrap

NO INVERT
canvas

================================

wikipedia.org

INVERT
.mwe-popups-discreet > svg
.mw-ext-score
.mw-mmv-overlay
#Vorlage_Infobox_Chemikalie > tbody > tr:nth-child(2) > td > a

NO INVERT
.mwe-math-fallback-image-inline
.mwe-math-fallback-image-display
.mwe-popups image
img[src*="svg.png"]
img[alt^="Skeletal" i]
img[alt^="Structural" i]

================================

www.baidu.com

INVERT
.s_btn_wr

CSS
.wrapper_new #head.s_down {
    box-shadow: none !important;
}

================================

www.hao123.com

NO INVERT
.icon-site

================================

www.ixigua.com

INVERT
.playerSection__left xg-controls
.playerSection__right
.player__ExtraInfo

================================

www.kuaishou.com

INVERT
.header-dark

================================

www.npmjs.com

CSS
.highlight pre {
    background: #d8d8d8; !important;
}

================================

www.v2ex.com

INVERT
.page_normal
.page_current
.page_input
td.super.button

CSS
#Top {
    border-bottom-color: #fff !important;
}
#Wrapper {
    background-color: #f1f1f1 !important;
    background-image: none !important;
}
.box {
    box-shadow: none !important;
}
.node-header > .page-content-header {
    background-color: #fff !important;
    color: #282828 !important;
}

================================

youtube.com

INVERT
html[dark=true] #scrim
.html5-video-player
.has-custom-banner
#theater-background
#watch-appbar-playlist
html:not([dark=true]) #header > #background
html:not([dark=true]) #links-holder yt-formatted-string
html:not([dark=true]) #subscribe-button
ytd-thumbnail-overlay-time-status-renderer
ytd-thumbnail-overlay-toggle-button-renderer
paper-toast
ytd-masthead[dark]
html:not([dark=true]) ytd-masthead[dark] #avatar-btn

NO INVERT
html[dark=true]
html[dark=true] *
.html5-video-player *
.has-custom-banner *
#watch-appbar-playlist *

CSS
#scrim.app-drawer {
    background: rgba(255, 255, 255, 0.5);
}
#player-theater-container {
    background: none !important;
}

    `;function a(e){return e.replace(/\r/g,"").split("\n").map(e=>e.trim()).filter(e=>e)}function r(e){return e.concat("").join("\n")}function o(e){return e.length!=null}function t(r,a){if(o(r)){for(let e=0,o=r.length;e<o;e++){a(r[e])}}else{for(const e of r){a(e)}}}function l(o,e){t(e,e=>o.push(e))}function i(e,d){const o=[];const r=e.replace(/\r/g,"").split(/^\s*={2,}\s*$/gm);r.forEach(e=>{const n=e.split("\n");const l=[];n.forEach((e,o)=>{if(e.match(/^[A-Z]+(\s[A-Z]+){0,2}$/)){l.push(o)}});if(l.length===0){return}const c={url:a(n.slice(0,l[0]).join("\n"))};l.forEach((e,o)=>{const r=n[e].trim();const a=n.slice(e+1,o===l.length-1?n.length:l[o+1]).join("\n");const t=d.getCommandPropName(r);if(!t){return}const i=d.parseCommandValue(r,a);c[t]=i});o.push(c)});return o}function n(e,o){return e.localeCompare(o)}function c(o,i){const n=[];o.forEach((t,e)=>{l(n,t.url);i.props.forEach(e=>{const o=i.getPropCommandName(e);const r=t[e];if(i.shouldIgnoreProp(e,r)){return}n.push("");n.push(o);const a=i.formatPropValue(e,r);if(a){n.push(a)}});if(e<o.length-1){n.push("");n.push("=".repeat(32));n.push("")}});n.push("");return n.join("\n")}function d(e){const o=e.slice().sort((e,o)=>n(e.url[0],o.url[0]));return c(o,{props:Object.values(m),getPropCommandName:o=>Object.entries(m).find(([,e])=>e===o)[0],formatPropValue:(e,o)=>{if(e==="css"){return o.trim().replace(/\n+/g,"\n")}return r(o).trim()},shouldIgnoreProp:(e,o)=>{if(e==="css"){return!o}return!(Array.isArray(o)&&o.length>0)}})}const m={INVERT:"invert","NO INVERT":"noinvert","REMOVE BG":"removebg",CSS:"css"};function s(e){return i(e,{commands:Object.keys(m),getCommandPropName:e=>m[e],parseCommandValue:(e,o)=>{if(e==="CSS"){return o.trim()}return a(o)}})}function u(e){return e.map(e=>e.replace(/\,$/,"")).join(",\n")}function p(e){const o=[];if(e.invert&&e.invert.length>0){o.push(`${u(e.invert)} {`);o.push(`  -webkit-filter: url(#dark-mode-reverse-filter) !important;`);o.push(`  filter: url(#dark-mode-reverse-filter) !important;`);o.push("}")}if(e.noinvert&&e.noinvert.length>0){o.push(`${u(e.noinvert)} {`);o.push("  -webkit-filter: none !important;");o.push("  filter: none !important;");o.push("}")}if(e.removebg&&e.removebg.length>0){o.push(`${u(e.removebg)} {`);o.push("  background: white !important;");o.push("}")}return o.join("\n")}function g(a,t){for(let r in t){let e=t[r].url[0];let o=new RegExp(e,"ig");if(o.test(a)){return t[r]}}return{}}function b(e,o){const r=g(e,o);const a=[];if(Object.keys(r).length>0){a.push("/* Reverse rule */");a.push(p(r));a.push("");if(r.css&&r.css.length>0){a.push("");a.push("/* Custom rules */");a.push(r.css)}}return a.join("\n")}let h=s(e);let v=b(location.href,h);return v}();