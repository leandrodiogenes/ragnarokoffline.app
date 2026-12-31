/**
 * UI/Components/CartaCelebra/CartaCelebra.js — celebração de carta (épico 29, #414, #415).
 *
 * O servidor avisa cada carta do Álbum que entra na mochila por uma fonte permitida (album.hpp, album_card_event):
 *   @@event carta <carta> <tier 1-3> <fonte> <ref> <chance base> <chance com bônus> <abates> <no Álbum> <meta> <nova 0|1> <qtd>
 * Fontes: drop, mvp, steal, box, bounty, frag, group, market. Chances em 0,01%.
 *
 * O que aparece (prévia aprovada: previews/celebracao-carta-v3.html):
 *   - MVP: a lendária, no centro, acima do personagem (a base do palco fica no meio da tela). Sempre, mesmo repetida.
 *   - Chefe e comum: faixa no topo (violeta / prata) enquanto o Álbum pede a carta; depois, aviso compacto.
 *   - Mercado Central: sempre compacto.
 *   - Rajada (o que chega em até 0,6 s, no máximo 1,5 s): um leque com todas, na cor da melhor. O MVP ganha a lendária dele antes.
 *   - Caixas em sequência: contador no topo; 3 s depois da última, resumo em leque; o MVP fecha como final.
 *   - A carta voa para a mochila (janela aberta, senão o botão Item da BasicInfo). O depósito no Álbum continua manual.
 * Não atrapalhar (#415):
 *   - Camada no <body>, abaixo do cursor do jogo; só a carta pega clique, e só depois que apareceu inteira.
 *   - Em combate (bateu ou apanhou nos últimos 3 s) a lendária espera: aviso dourado fixo com "Ver agora"; toca após 3 s de calma.
 *     Apanhou durante a lendária: ela voa para a mochila na hora. Com o Auto Caça ligado não espera.
 *   - Esc fecha a grande na hora (globalThis.__escapeLayers, antes do menu) e o resto da fila vira aviso compacto.
 * Faixas, leques, avisos pequenos e o contador de caixas entram na coluna da central de notificações (NotifyCenter, épico 30):
 * nada sobrepõe os avisos dos módulos nem o loot. A lendária fica na camada própria e pausa a coluna enquanto toca.
 * Preferências (Esc → Notificações, CartaConfig.js): NotifyCenter.prefs, por conta no @cdata, espaço "carta".
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import DB from 'DB/DBManager.js';
import Session from 'Engine/SessionStorage.js';
import ChatBox from 'UI/Components/ChatBox/ChatBox.js';
import Notify from 'UI/Components/NotifyCenter/NotifyCenter.js';
import Runtime from 'Plugins/Ragnarok/ExtensionRuntime.mjs';
import DropChance from 'UI/Components/DropChance/DropChance.js';
import { mobName, cardArt, fmt } from 'UI/Components/CacadasWindow/CacadasShared.js';

// ---------------------------------------------------------------- preferências (na central: NotifyCenter.prefs)
const prefs = Notify.prefs;   // mode, volume, wait, dFaixa, dLeg, dMini

// ---------------------------------------------------------------- camada
const CSS = `
:host{all:initial}
.root{position:fixed;inset:0;pointer-events:none;font:14px/1.45 "Segoe UI",Arial,sans-serif;color:#e9e4d8}
canvas.fx{position:absolute;inset:0;width:100%;height:100%}
.big{position:absolute;inset:0}
.vignette{position:absolute;inset:0;background:radial-gradient(ellipse at 50% 46%,rgba(0,0,0,0) 22%,rgba(5,3,0,.66) 78%);opacity:0}
.flash{position:absolute;inset:0;background:radial-gradient(circle at 50% 30%,rgba(255,246,214,.95),rgba(255,190,90,.35) 22%,transparent 55%);opacity:0;mix-blend-mode:screen}
.stage{position:absolute;left:50%;bottom:50%;transform:translateX(-50%) scale(var(--km,1));transform-origin:50% 100%;display:flex;flex-direction:column;align-items:center;gap:10px}
.title{position:relative;font-family:"Cinzel","Trajan Pro","Palatino Linotype","Book Antiqua",Georgia,serif;font-weight:700;letter-spacing:.12em;white-space:nowrap;line-height:1}
.title .ch{display:inline-block;opacity:0;background:linear-gradient(180deg,#fff6d6 0%,#ffd36a 42%,#a8601a 54%,#ffd36a 68%,#fff6d6 100%);-webkit-background-clip:text;background-clip:text;color:transparent}
.title .txt{filter:drop-shadow(0 2px 0 #3a1e00) drop-shadow(0 0 18px rgba(255,160,50,.55))}
.title .shine{position:absolute;inset:0;background:linear-gradient(100deg,transparent 35%,rgba(255,255,255,.95) 50%,transparent 65%);background-size:250% 100%;background-position:150% 0;-webkit-background-clip:text;background-clip:text;color:transparent;opacity:0}
.title.run-shine .shine{opacity:1;animation:shine 1.4s ease-in-out .2s}
@keyframes shine{from{background-position:150% 0}to{background-position:-60% 0}}
.title.epic .txt{filter:drop-shadow(0 2px 0 #1a0b2c) drop-shadow(0 0 14px rgba(170,100,255,.55))}
.title.epic .ch{background-image:linear-gradient(180deg,#f4e6ff 0%,#d6a2f9 45%,#4a2577 55%,#d6a2f9 70%,#f4e6ff 100%)}
.title.silver .txt{filter:drop-shadow(0 2px 0 #151a22) drop-shadow(0 0 12px rgba(200,220,255,.45))}
.title.silver .ch{background-image:linear-gradient(180deg,#fff 0%,#dfe6f0 42%,#5d6778 54%,#dfe6f0 68%,#fff 100%)}
.kicker{font-size:13px;letter-spacing:.38em;text-transform:uppercase;color:#ffe7b0;opacity:0;text-shadow:0 0 10px rgba(255,160,50,.6);white-space:nowrap}
.kicker.epic{color:#ecd6ff;text-shadow:0 0 10px rgba(170,100,255,.6)}
.kicker.silver{color:#eef2f8;text-shadow:0 0 10px rgba(200,220,255,.5)}
.cardwrap{position:relative;width:210px;height:280px;perspective:1100px;flex:none}
.rays{position:absolute;left:50%;top:50%;width:1100px;height:1100px;margin:-550px 0 0 -550px;border-radius:50%;background:repeating-conic-gradient(from 0deg,rgba(255,214,120,.30) 0deg 5deg,rgba(255,214,120,0) 5deg 15deg);
 -webkit-mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 20%,transparent 62%);mask:radial-gradient(circle,#000 0,rgba(0,0,0,.6) 20%,transparent 62%);opacity:0;mix-blend-mode:screen}
.rays.b{background:repeating-conic-gradient(from 7deg,rgba(255,240,200,.22) 0deg 2deg,rgba(255,240,200,0) 2deg 11deg)}
.halo{position:absolute;left:50%;top:50%;width:520px;height:520px;margin:-260px 0 0 -260px;border-radius:50%;background:radial-gradient(circle,rgba(255,214,120,.55),rgba(255,150,40,.18) 40%,transparent 68%);opacity:0;mix-blend-mode:screen}
.ring{position:absolute;left:50%;top:50%;width:160px;height:160px;margin:-80px 0 0 -80px;border-radius:50%;border:3px solid rgba(255,226,150,.95);box-shadow:0 0 24px rgba(255,180,60,.9),inset 0 0 24px rgba(255,180,60,.7);opacity:0}
.card3d{position:absolute;inset:0;transform-style:preserve-3d;pointer-events:none}
.card3d.ready{pointer-events:auto;cursor:pointer}
.face{position:absolute;inset:0;border-radius:min(10px, var(--ui-r-max, 99px));backface-visibility:hidden;-webkit-backface-visibility:hidden;overflow:hidden}
.face.front{transform:rotateY(180deg);background:#1a1410;box-shadow:0 0 0 2px #ffe4a0,0 0 28px 6px rgba(255,170,60,.75),0 18px 40px rgba(0,0,0,.6)}
.face.front img{width:100%;height:100%;display:block}
.face.front::after{content:"";position:absolute;inset:-40%;background:linear-gradient(115deg,transparent 40%,rgba(255,255,255,.55) 48%,rgba(255,230,160,.25) 52%,transparent 60%);transform:translateX(-80%)}
.face.front.foil::after{animation:foil 1.6s ease-in-out}
@keyframes foil{to{transform:translateX(80%)}}
.face.back{background:radial-gradient(circle at 50% 50%,rgba(255,210,120,.22),transparent 45%),repeating-linear-gradient(45deg,rgba(255,210,120,.06) 0 6px,transparent 6px 12px),linear-gradient(160deg,#2b1d0c,#120b04);
 box-shadow:inset 0 0 0 3px #c99a46,inset 0 0 0 7px #2b1d0c,inset 0 0 0 8px #8a6227,0 0 22px rgba(255,170,60,.5)}
.face.back svg{position:absolute;left:50%;top:50%;width:52%;height:auto;transform:translate(-50%,-50%);filter:drop-shadow(0 0 8px rgba(255,190,80,.8))}
.cardwrap.epic .face.front{box-shadow:0 0 0 2px #ecd2ff,0 0 24px 5px rgba(170,100,255,.7),0 14px 34px rgba(0,0,0,.6)}
.cardwrap.epic .face.back{filter:hue-rotate(225deg) saturate(.9)}
.cardwrap.silver .face.front{box-shadow:0 0 0 2px #eef3fa,0 0 20px 4px rgba(200,220,255,.6),0 12px 28px rgba(0,0,0,.6)}
.cardwrap.silver .face.back{filter:grayscale(1) brightness(1.35) contrast(1.05)}
.seal{position:absolute;right:-26px;top:-22px;width:84px;height:84px;border-radius:50%;display:grid;place-items:center;text-align:center;z-index:2;
 background:radial-gradient(circle at 35% 30%,#ff8a5a,#c2261c 55%,#7a0f0c);border:3px solid #ffd36a;box-shadow:0 0 0 3px #5a1206,0 6px 16px rgba(0,0,0,.6),0 0 20px rgba(255,120,60,.6);
 color:#fff3d0;font:800 11px/1.05 "Segoe UI",Arial,sans-serif;text-shadow:0 1px 0 #5a1206;opacity:0}
.seal b{display:block;font-size:17px}
.seal.copy{background:radial-gradient(circle at 35% 30%,#6a7a95,#2b3446 60%,#151a24);border-color:#c9d3e6;box-shadow:0 0 0 3px #10141c,0 6px 16px rgba(0,0,0,.6)}
.seal.sm{width:58px;height:58px;right:-18px;top:-16px;font-size:8.5px;border-width:2px}.seal.sm b{font-size:12.5px}
.seal.xs{width:40px;height:40px;right:-12px;top:-12px;font-size:0;border-width:2px;box-shadow:0 0 0 2px #5a1206,0 3px 8px rgba(0,0,0,.6)}.seal.xs b{font-size:10px}
.name{font-family:"Cinzel","Palatino Linotype","Book Antiqua",Georgia,serif;font-size:26px;font-weight:700;color:#ffe2a0;text-shadow:0 2px 0 #3a1e00,0 0 14px rgba(255,160,50,.5);opacity:0;white-space:nowrap}
.name.epic{color:#efd9ff;text-shadow:0 2px 0 #1a0b2c,0 0 12px rgba(170,100,255,.5)}
.name.silver{color:#f3f6fb;text-shadow:0 2px 0 #151a22,0 0 10px rgba(200,220,255,.45)}
.ribbon{position:relative;padding:6px 34px;color:#2a1600;font-weight:700;font-size:14px;letter-spacing:.06em;background:linear-gradient(180deg,#ffe7a3,#e4a845 55%,#b9781f);opacity:0;white-space:nowrap;
 clip-path:polygon(0 0,100% 0,calc(100% - 14px) 50%,100% 100%,0 100%,14px 50%);text-shadow:0 1px 0 rgba(255,240,200,.6)}
.chips{display:flex;gap:8px;opacity:0}
.chip{padding:4px 10px;border-radius:999px;font-size:12.5px;background:rgba(20,12,2,.78);border:1px solid rgba(255,210,120,.45);color:#ffe9bd;white-space:nowrap}
.chip .pb{display:inline-block;vertical-align:middle;width:48px;height:6px;border-radius:3px;background:#3a2a12;margin-left:6px;overflow:hidden}
.chip .pb i{display:block;height:100%;background:linear-gradient(90deg,#ffd36a,#ff9b2f)}
.chips.epic .chip{background:rgba(16,8,28,.8);border-color:rgba(214,162,249,.45);color:#f0dcff}
.chips.epic .chip .pb{background:#2a1a40}.chips.epic .chip .pb i{background:linear-gradient(90deg,#e2bcff,#9a5be0)}
.chips.silver .chip{background:rgba(14,17,23,.82);border-color:rgba(214,222,235,.45);color:#eef2f8}
.chips.silver .chip .pb{background:#2a303b}.chips.silver .chip .pb i{background:linear-gradient(90deg,#fff,#9eabc0)}
.hint{font-size:11.5px;color:rgba(255,240,210,.6);opacity:0;white-space:nowrap}
.top{position:relative}
.banner{position:relative;display:flex;align-items:center;gap:22px;padding:16px 30px 16px 18px;border-radius:min(12px, var(--ui-r-max, 99px));opacity:0;
 background:linear-gradient(100deg,rgba(26,12,44,.92),rgba(14,8,26,.88));border:1px solid rgba(214,162,249,.55);box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 40px rgba(150,80,240,.35),0 18px 40px rgba(0,0,0,.55)}
.banner.silver{gap:18px;padding:12px 26px 12px 14px;background:linear-gradient(100deg,rgba(30,34,44,.93),rgba(15,17,23,.9));border-color:rgba(220,228,240,.55);box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 30px rgba(190,210,240,.25),0 14px 32px rgba(0,0,0,.5)}
.banner.gold{background:linear-gradient(100deg,rgba(40,26,6,.94),rgba(18,12,4,.9));border-color:rgba(255,210,120,.6);box-shadow:0 0 0 1px rgba(0,0,0,.6),0 0 40px rgba(255,160,50,.35),0 18px 40px rgba(0,0,0,.55)}
.banner::before{content:"";position:absolute;inset:0;border-radius:min(12px, var(--ui-r-max, 99px));background:linear-gradient(105deg,transparent 30%,rgba(230,200,255,.22) 50%,transparent 70%);background-size:250% 100%;background-position:160% 0;pointer-events:none}
.banner.silver::before,.banner.gold::before{background-image:linear-gradient(105deg,transparent 30%,rgba(255,255,255,.22) 50%,transparent 70%)}
.banner.sweep::before{animation:bsweep 1.5s ease-in-out .3s}
@keyframes bsweep{to{background-position:-60% 0}}
.banner .cardwrap{width:126px;height:168px}
.banner.silver .cardwrap{width:105px;height:140px}
.banner .text{display:flex;flex-direction:column;gap:7px;align-items:flex-start}
.banner .name{font-size:22px}.banner.silver .name{font-size:19px}
.banner .hint{position:absolute;right:12px;bottom:6px;font-size:10.5px}
.banner.fan{flex-direction:column;align-items:center;gap:12px;padding:14px 24px 42px}
.banner.fan .hint{right:auto;left:50%;transform:translateX(-50%);bottom:5px}
.banner.fan .head{display:flex;flex-direction:column;align-items:center;gap:6px}
.banner.fan .sub{font-size:13px;color:#d9d3e4;opacity:0}
.fanrow{display:flex;align-items:flex-end;gap:10px;margin-top:14px}
.fanrow .cardwrap{width:var(--cw);height:calc(var(--cw) * 4 / 3)}
.fanrow .cardwrap .face{border-radius:min(6px, var(--ui-r-max, 99px))}
.fanrow .cardwrap.hl{transform:translateY(-6px) scale(1.12);margin:0 6px}
.fanrow .cardwrap .tg{position:absolute;left:50%;bottom:-17px;transform:translateX(-50%);font-size:10px;white-space:nowrap;color:#cfd6e2;opacity:0}
.fanrow .cardwrap.epic .tg{color:#e2bcff}.fanrow .cardwrap.gold .tg{color:#ffd88a}
.banner.combo{padding-bottom:30px}
.banner.combo .name{opacity:0;font-size:22px}
.banner.combo .sub{max-width:560px;text-align:center;color:#ffe9bd}
.cacts{display:flex;align-items:center;gap:10px;margin-top:10px;opacity:0;pointer-events:auto}
.cacts button{font:bold 13px "Segoe UI",Arial,sans-serif;padding:6px 14px;border-radius:min(7px, var(--ui-r-max, 99px));cursor:pointer;border:1px solid rgba(255,210,120,.6);background:rgba(20,12,2,.78);color:#ffe9bd}
.cacts button:hover{background:rgba(60,38,8,.9)}
.cacts .cgo{background:linear-gradient(#ffd36a,#ff9b2f);border-color:#ffd36a;color:#2a1600}
.cacts .cgo:hover{background:linear-gradient(#ffe08a,#ffad4a);filter:brightness(1.05)}
.cacts .cgo:disabled{opacity:.6;cursor:default}
.cacts .cstate{font-size:12px;color:rgba(255,240,210,.75)}
.mini{position:relative;display:flex;align-items:center;gap:12px;padding:8px 20px 8px 8px;border-radius:min(10px, var(--ui-r-max, 99px));overflow:hidden;min-width:320px;
 background:linear-gradient(100deg,rgba(30,34,44,.94),rgba(15,17,23,.92));border:1px solid rgba(220,228,240,.6);box-shadow:0 0 20px rgba(200,215,240,.2)}
.mini::after{content:"";position:absolute;inset:0;background:linear-gradient(105deg,transparent 35%,rgba(255,255,255,.25) 50%,transparent 65%);background-size:260% 100%;background-position:160% 0;animation:bsweep 1.3s ease-in-out .15s forwards;pointer-events:none}
.mini img{width:42px;height:56px;border-radius:min(4px, var(--ui-r-max, 99px));box-shadow:0 0 0 1px #eef3fa,0 0 10px rgba(200,220,255,.5);background:#1a1410}
.mini b{display:block;font-family:"Cinzel","Palatino Linotype",Georgia,serif;font-size:15px;background:linear-gradient(180deg,#fff,#dfe6f0 45%,#7d8799 56%,#eef3fa);-webkit-background-clip:text;background-clip:text;color:transparent}
.mini small{display:block;color:#c8ccd4;font-size:12px}
.mini.gold{background:linear-gradient(100deg,rgba(40,26,6,.94),rgba(18,12,4,.92));border-color:rgba(255,210,120,.65);box-shadow:0 0 24px rgba(255,160,50,.3)}
.mini.gold img{box-shadow:0 0 0 1px #ffe4a0,0 0 10px rgba(255,170,60,.6)}
.mini.gold b{background-image:linear-gradient(180deg,#fff6d6,#ffd36a 45%,#a8601a 56%,#ffe7a3)}.mini.gold small{color:#e6d6b5}
.mini.epic{background:linear-gradient(100deg,rgba(30,14,48,.94),rgba(14,8,26,.92));border-color:rgba(214,162,249,.6);box-shadow:0 0 22px rgba(150,80,240,.3)}
.mini.epic img{box-shadow:0 0 0 1px #ecd2ff,0 0 10px rgba(170,100,255,.6)}
.mini.epic b{background-image:linear-gradient(180deg,#f4e6ff,#d6a2f9 45%,#4a2577 56%,#f4e6ff)}.mini.epic small{color:#dccbee}
.mini .go{margin-left:6px;pointer-events:auto;cursor:pointer;border:1px solid rgba(255,210,120,.7);background:linear-gradient(#5a3c10,#3a260a);color:#ffe2a0;border-radius:min(6px, var(--ui-r-max, 99px));padding:4px 10px;font:600 12px "Segoe UI",Arial,sans-serif;white-space:nowrap}
.tally{display:flex;flex-direction:column;gap:6px;padding:9px 14px 10px;border-radius:min(10px, var(--ui-r-max, 99px));min-width:340px;background:linear-gradient(100deg,rgba(30,34,44,.94),rgba(15,17,23,.92));border:1px solid rgba(220,228,240,.5);box-shadow:0 0 18px rgba(200,215,240,.18)}
.tally.epic{border-color:rgba(214,162,249,.6);box-shadow:0 0 22px rgba(150,80,240,.3)}
.tally.gold{border-color:rgba(255,210,120,.65);box-shadow:0 0 24px rgba(255,160,50,.35)}
.tally .hd{display:flex;justify-content:space-between;align-items:baseline;gap:16px}
.tally .hd b{font-family:"Cinzel","Palatino Linotype",Georgia,serif;font-size:14px;color:#eef2f8}
.tally .hd .n{font:700 18px "Segoe UI",Arial,sans-serif;color:#fff}
.tally small{color:#c8ccd4;font-size:12px}
.tally .th{display:flex;gap:5px;height:44px;align-items:flex-end}
.tally .th img{width:30px;height:40px;border-radius:min(3px, var(--ui-r-max, 99px));box-shadow:0 0 0 1px #c8d1de;background:#1a1410}
.tally .th img.epic{box-shadow:0 0 0 1px #d6a2f9,0 0 8px rgba(170,100,255,.7);width:33px;height:44px}
.tally .th img.gold{box-shadow:0 0 0 1px #ffd36a,0 0 10px rgba(255,170,60,.8);width:33px;height:44px}
.tally .th img.nw{outline:2px solid #ff6a4a;outline-offset:1px}
.land{position:absolute;width:0;height:0}
.land i{position:absolute;left:-26px;top:-26px;width:52px;height:52px;border-radius:50%;border:2px solid #ffd36a;animation:landRing .8s ease-out forwards}
.land.epic i{border-color:#d6a2f9}.land.silver i{border-color:#e6edf7}
.land b{position:absolute;left:0;top:-30px;transform:translateX(-50%);font:800 15px "Segoe UI",Arial,sans-serif;color:#ffd36a;text-shadow:0 1px 0 #000,0 0 8px rgba(255,170,60,.8);white-space:nowrap;animation:plusUp 1.3s ease-out forwards}
.land.epic b{color:#e2bcff;text-shadow:0 1px 0 #000,0 0 8px rgba(180,110,255,.8)}.land.silver b{color:#f2f6fb;text-shadow:0 1px 0 #000,0 0 8px rgba(210,225,245,.8)}
@keyframes landRing{from{transform:scale(.3);opacity:1}to{transform:scale(1.6);opacity:0}}
@keyframes plusUp{from{opacity:0;transform:translate(-50%,6px)}20%{opacity:1}to{opacity:0;transform:translate(-50%,-26px)}}
`;

const STYLE = { mvp: 'gold', boss: 'epic', normal: 'silver' }, RANK = { normal: 1, boss: 2, mvp: 3 };
const TIER = ['', 'normal', 'boss', 'mvp'];
const PAL = { gold: ['#fff6d6', '#ffe7a3', '#ffd36a', '#ffb84a', '#ff9b2f'], epic: ['#f4e6ff', '#e2bcff', '#d6a2f9', '#b77ff0', '#9a5be0'], silver: ['#ffffff', '#f2f6fb', '#dfe6f0', '#c4cfdf', '#a9c4ff'] };
const BACK = '<svg viewBox="0 0 100 100" fill="none" stroke="#ffd36a" stroke-width="2"><circle cx="50" cy="50" r="44"/><circle cx="50" cy="50" r="36" stroke-width="1" opacity=".6"/><path d="M50 10 L58 42 L90 50 L58 58 L50 90 L42 58 L10 50 L42 42 Z" fill="rgba(255,211,106,.18)"/><circle cx="50" cy="50" r="7" fill="#ffd36a"/></svg>';
const BATCH = 600, BATCH_MAX = 1500, BOX_IDLE = 3000, CALM = 3000;

let host = null, root = null, bigEl = null, cv = null, ctx = null, curTop = null, legPaused = false;
let KM = 1;

function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const anim = (e, kf, o) => e.animate(kf, Object.assign({ fill: 'forwards', easing: 'ease-out' }, o));
const wait = ms => new Promise(r => setTimeout(r, ms));
const spans = t => [...t].map(ch => `<span class="ch">${ch === ' ' ? '&nbsp;' : esc(ch)}</span>`).join('');
const itemName = id => DB.getItemInfo(id)?.identifiedDisplayName || `Item #${id}`;
const shortName = n => n.replace(/ Card$/, '');

function size() {
	const w = window.innerWidth, h = window.innerHeight, d = window.devicePixelRatio || 1;
	if (cv) { cv.width = w * d; cv.height = h * d; ctx.setTransform(d, 0, 0, d, 0, 0); }
	KM = Math.min(1, (h * 0.5 - 8) / 520);   // a lendária; a faixa e o leque usam a escala da coluna (Notify.k)
	root?.style.setProperty('--km', KM);
}
function ensure() {
	Notify.ensure();
	Notify.addStyle(CSS);   // faixa, leque e avisos pequenos moram na coluna da central
	if (host?.isConnected) return;
	host = document.createElement('div');
	host.id = 'CartaCelebra';
	host.setAttribute('data-ui-touch', '');   // o toque na carta é interface: não anda o personagem
	host.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;z-index:2147482800;pointer-events:none';
	const sh = host.attachShadow({ mode: 'open' }), st = el('style');
	st.textContent = CSS;
	root = el('div', 'root');
	cv = el('canvas', 'fx'); ctx = cv.getContext('2d');
	bigEl = el('div', 'big');
	root.append(cv, bigEl);
	sh.append(st, root);
	// clique na carta não chega ao jogo (andar/atacar)
	for (const type of ['mousedown', 'mouseup', 'click', 'contextmenu', 'touchstart', 'touchend'])
		root.addEventListener(type, e => e.stopPropagation());
	document.body.append(host);
	// o cursor do jogo (div de z-index 9999) fica acima desta camada (mesma regra do HoverCard)
	if (!document.getElementById('hovercard-cursor-css')) {
		const top = document.createElement('style');
		top.id = 'hovercard-cursor-css';
		top.textContent = 'body > .cursor { z-index: 2147483646 !important; }';
		document.head.append(top);
	}
	size();
}
window.addEventListener('resize', () => { if (host) size(); });
function center(e) { const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

// ---------------------------------------------------------------- partículas
let P = [], emit = null, rafOn = false;
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[(Math.random() * a.length) | 0];
function burst(x, y, n, pal, sp) {
	for (let i = 0; i < n; i++) {
		const a = Math.random() * Math.PI * 2, v = sp * rnd(0.25, 1);
		P.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - sp * 0.15, g: 0.05, drag: 0.975, life: 1, dec: rnd(0.006, 0.016), s: rnd(1, 3.2) * Math.max(0.6, KM), c: pick(pal), k: Math.random() < 0.25 ? 'star' : 'spark', tw: rnd(0, 6) });
	}
	run();
}
function ember(cx, cy, w, pal) { P.push({ x: cx + rnd(-w, w), y: cy + rnd(-20, 60) * KM, vx: rnd(-0.2, 0.2), vy: rnd(-1.6, -0.5), g: -0.004, drag: 0.995, life: 1, dec: rnd(0.005, 0.01), s: rnd(0.8, 2.2), c: pick(pal), k: 'ember', tw: rnd(0, 6) }); }
function star(x, y, r) { ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, rr = i % 2 ? r * 0.28 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); ctx.fill(); }
function tick() {
	if (!ctx) { rafOn = false; return; }
	ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
	if (emit) for (let i = 0; i < emit.rate; i++) ember(emit.x, emit.y, emit.w, emit.pal);
	ctx.globalCompositeOperation = 'lighter';
	P = P.filter(p => p.life > 0);
	for (const p of P) {
		p.vx *= p.drag; p.vy = p.vy * p.drag + p.g; p.x += p.vx; p.y += p.vy; p.life -= p.dec; p.tw += 0.2;
		if (p.k === 'ember') p.vx += Math.sin(p.tw * 0.3) * 0.03;
		const a = Math.max(0, p.life) * (p.k === 'star' ? 0.6 + 0.4 * Math.sin(p.tw) : 1);
		ctx.globalAlpha = a * 0.35; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.s * 3.2, 0, 7); ctx.fill();
		ctx.globalAlpha = a;
		if (p.k === 'star') star(p.x, p.y, p.s * 3); else { ctx.beginPath(); ctx.arc(p.x, p.y, p.s, 0, 7); ctx.fill(); }
	}
	ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
	if (P.length || emit) requestAnimationFrame(tick); else rafOn = false;
}
function run() { if (!rafOn) { rafOn = true; requestAnimationFrame(tick); } }

// ---------------------------------------------------------------- som (sintetizado, sem arquivo)
let AC = null;
const vol = () => Math.max(0, Math.min(100, prefs.volume | 0)) / 100;
function ac() { try { return AC || (AC = new (window.AudioContext || window.webkitAudioContext)()); } catch { return null; } }
function tone(f, t0, dur, type = 'triangle', v = 0.18, attack = 0.01) {
	const a = ac(); if (!a) return;
	const o = a.createOscillator(), g = a.createGain(), lp = a.createBiquadFilter(), now = a.currentTime;
	o.type = type; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 3800;
	g.gain.setValueAtTime(0, now + t0); g.gain.linearRampToValueAtTime(v * vol(), now + t0 + attack); g.gain.exponentialRampToValueAtTime(0.0001, now + t0 + dur);
	o.connect(lp).connect(g).connect(a.destination); o.start(now + t0); o.stop(now + t0 + dur + 0.05);
}
function boom(t0, v = 0.5) {
	const a = ac(); if (!a) return;
	const now = a.currentTime, o = a.createOscillator(), g = a.createGain();
	o.type = 'sine'; o.frequency.setValueAtTime(120, now + t0); o.frequency.exponentialRampToValueAtTime(38, now + t0 + 0.5);
	g.gain.setValueAtTime(v * vol(), now + t0); g.gain.exponentialRampToValueAtTime(0.0001, now + t0 + 0.7);
	o.connect(g).connect(a.destination); o.start(now + t0); o.stop(now + t0 + 0.8);
	const n = a.createBufferSource(), b = a.createBuffer(1, a.sampleRate * 0.4, a.sampleRate), d = b.getChannelData(0);
	for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3);
	const ng = a.createGain(), f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900; ng.gain.value = v * 0.5 * vol();
	n.buffer = b; n.connect(f).connect(ng).connect(a.destination); n.start(now + t0);
}
const SFX = {
	gold() {
		boom(0.55); const N = [523.25, 659.25, 783.99, 1046.5];
		[[N[0], 0.95], [N[1], 1.07], [N[2], 1.19]].forEach(([f, t]) => { tone(f, t, 0.35, 'sawtooth', 0.07); tone(f, t, 0.4, 'triangle', 0.12); });
		N.forEach(f => { tone(f, 1.33, 2.4, 'sawtooth', 0.045, 0.04); tone(f, 1.33, 2.6, 'triangle', 0.09, 0.04); });
		[1568, 1318.5, 2093, 1568, 1977].forEach((f, i) => tone(f, 1.45 + i * 0.11, 0.9, 'sine', 0.05));
	},
	epic() {
		[[659.25, 0], [987.77, 0.12], [1318.5, 0.24]].forEach(([f, t]) => { tone(f, 0.35 + t, 0.9, 'sine', 0.1); tone(f * 2, 0.35 + t, 0.5, 'sine', 0.03); });
		[1975, 2637, 2349, 3136].forEach((f, i) => tone(f, 0.75 + i * 0.07, 0.6, 'sine', 0.025));
	},
	silver() {
		[[1046.5, 0], [1568, 0.1]].forEach(([f, t]) => { tone(f, 0.3 + t, 0.7, 'sine', 0.08); tone(f * 2, 0.3 + t, 0.35, 'sine', 0.02); });
		[2637, 3136, 3951].forEach((f, i) => tone(f, 0.55 + i * 0.06, 0.45, 'sine', 0.018));
	},
	mini() { tone(1318.5, 0, 0.5, 'sine', 0.06); tone(1975, 0.09, 0.6, 'sine', 0.04); },
	tick(i) { tone(880 * Math.pow(2, (i % 8) / 12), 0, 0.18, 'sine', 0.035); },
	flip(i, tier) { const f = 660 * Math.pow(2, i / 12); tone(f, 0, 0.25, 'triangle', tier === 'normal' ? 0.04 : 0.08); if (tier !== 'normal') tone(f * 1.5, 0.05, 0.4, 'sine', 0.05); },
};
const play = (name, ...args) => { if (prefs.volume > 0) try { SFX[name](...args); } catch { /* sem áudio */ } };

// ---------------------------------------------------------------- textos
const complete = ev => ev.alb >= ev.need;
const albumTxt = ev => complete(ev) ? 'Álbum completo' : `Álbum ${ev.alb}/${ev.need}`;
const albumChip = ev => `<span class="chip">${albumTxt(ev)}${complete(ev) ? '' : ' · depositar'}<span class="pb"><i style="width:${Math.min(100, ev.alb / ev.need * 100)}%"></i></span></span>`;
function kickerOf(ev) {
	switch (ev.src) {
		case 'box': return esc(ev.box);
		case 'bounty': return 'Bounty Marker: meta cumprida';
		case 'frag': return 'Caçadas: fragmentos trocados';
		case 'steal': return `Roubada de ${esc(ev.mob)}`;
		case 'dungeon': return 'No baú de uma dungeon';
		case 'group': return 'Achada pelo grupo';
		default: return ev.tier === 'mvp' ? '★ &nbsp;MVP derrotado&nbsp; ★' : ev.tier === 'boss' ? 'Chefe derrotado' : `${esc(ev.mob)} derrotado`;
	}
}
function chipsOf(ev) {
	const a = [];
	if (ev.mine > 0) a.push(`Chance ${DropChance.percent(ev.mine, 'c')}`);
	if (ev.kills > 0) a.push(`no ${fmt(ev.kills)}º abate`);
	if (ev.src === 'box') a.push(`Saiu de ${esc(ev.box)}`);
	if (ev.qty > 1) a.push(`×${ev.qty}`);
	return a.map(t => `<span class="chip">${t}</span>`).join('') + albumChip(ev);
}
function sourceTxt(ev) {
	switch (ev.src) {
		case 'drop': case 'mvp': return ev.mine > 0 ? `${ev.mob}, ${DropChance.percent(ev.mine, 'c')}` : ev.mob;
		case 'steal': return `roubada de ${ev.mob}`;
		case 'dungeon': return 'no baú de uma dungeon';
		case 'box': return ev.box;
		case 'bounty': return 'Bounty Marker';
		case 'frag': return 'fragmentos das Caçadas';
		case 'group': return 'achada pelo grupo';
		case 'market': return 'Mercado Central';
		default: return '';
	}
}
const CHAT = { mvp: ['★ Carta lendária!', '#ffd88a'], boss: ['◆ Carta de chefe!', '#e6c8ff'], normal: ['◇ Carta!', '#e8eef6'] };
function chatLine(ev) {
	const [lead, color] = CHAT[ev.tier], src = sourceTxt(ev);
	const text = `${lead} Você obteve ${ev.card}${ev.qty > 1 ? ` ×${ev.qty}` : ''}${src ? ` (${src})` : ''}${ev.isNew ? ' · falta no Álbum' : complete(ev) ? '' : ` · ${albumTxt(ev)}`}`;
	try { ChatBox.addText(text, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG, color, false, { channel: 'loot' }); } catch { /* chat ainda não montado */ }
}

// ---------------------------------------------------------------- peças
function card(ev, style) {
	const w = el('div', 'cardwrap ' + style), c = el('div', 'card3d');
	c.append(el('div', 'face back', BACK));
	const f = el('div', 'face front'), img = new Image();
	if (ev.art) img.src = ev.art;
	f.append(img); c.append(f); w.append(c);
	return { w, c, f };
}
function seal(ev, size) {
	const cls = 'seal' + (ev.isNew ? '' : ' copy') + (size ? ' ' + size : '');
	if (size === 'xs') return el('div', cls, '<b>NOVA</b>');
	return el('div', cls, ev.isNew ? '<span><b>NOVA!</b>falta no Álbum</span>' : '<span><b>+1</b>na mochila</span>');
}
function stamp(s) {
	anim(s, [{ opacity: 0, transform: 'scale(2.4) rotate(-30deg)' }, { opacity: 1, transform: 'scale(.92) rotate(-12deg)', offset: 0.7 }, { opacity: 1, transform: 'scale(1) rotate(-12deg)' }], { duration: 380, easing: 'cubic-bezier(.5,0,.75,0)' });
	setTimeout(() => { if (s.isConnected) { const p = center(s); burst(p.x, p.y, 16, s.classList.contains('copy') ? PAL.silver : ['#ff8a5a', '#ffd36a', '#fff3d0'], 3); } }, 280);
}
/** Para onde a carta voa: a mochila aberta, senão o botão Item da BasicInfo, senão o canto de baixo. */
function bagRect() {
	const visible = n => { const r = n?.getBoundingClientRect?.(); return r && r.width > 0 && r.height > 0 ? r : null; };
	try {
		const inv = UIManager.getComponent('Inventory');
		const r = inv?.__active && (visible(inv._host) || visible(inv.ui?.[0]));
		if (r) return r;
	} catch { /* sem mochila */ }
	try {
		const bi = UIManager.getComponent('BasicInfo'), base = bi?.ui?.[0] || bi?._host?.shadowRoot || bi?._host;
		const r = visible(base?.querySelector?.('.item'));
		if (r) return r;
	} catch { /* sem BasicInfo */ }
	return { left: window.innerWidth - 70, top: window.innerHeight - 70, width: 40, height: 40 };
}
function landBag(style, text, my) {
	if (my !== undefined && my !== token) return;
	const r = bagRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
	const m = el('div', 'land ' + style, `<i></i><b>${esc(text)}</b>`);
	m.style.left = `${x}px`; m.style.top = `${y}px`;
	root.append(m); setTimeout(() => m.remove(), 1400);
	burst(x, y, 22, PAL[style], 3);
}
async function flyTo(node, style, my, k, ms = 800) {
	const a = node.getBoundingClientRect(), b = bagRect();
	const dx = ((b.left + b.width / 2) - (a.left + a.width / 2)) / k, dy = ((b.top + b.height / 2) - (a.top + a.height / 2)) / k, s = 34 / Math.max(1, a.width), pal = PAL[style];
	const trail = setInterval(() => {
		if (my !== token || !node.isConnected) { clearInterval(trail); return; }
		const p = center(node);
		for (let i = 0; i < 2; i++) P.push({ x: p.x + rnd(-6, 6), y: p.y + rnd(-6, 6), vx: rnd(-0.4, 0.4), vy: rnd(-0.4, 0.4), g: 0, drag: 0.96, life: 0.9, dec: 0.035, s: rnd(1, 2.2), c: pick(pal), k: 'spark', tw: 0 });
		run();
	}, 16);
	await anim(node, [{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * 0.35}px,${dy * 0.1 - 60}px) scale(.55)`, opacity: 1, offset: 0.4 }, { transform: `translate(${dx}px,${dy}px) scale(${s})`, opacity: 0.2 }], { duration: ms, easing: 'cubic-bezier(.5,0,.75,.4)' }).finished.catch(() => {});
	clearInterval(trail);
	if (my === token) node.style.visibility = 'hidden';
}

// ---------------------------------------------------------------- combate (#415)
let lastHit = 0;
try {
	Runtime.scope('carta-celebra').api.on('combat:damage', e => {
		const me = Session.Entity?.GID;
		if (!me || (e.source !== me && e.target !== me)) return;
		lastHit = Date.now();
		if (bigActive?.tier === 'mvp' && holdsForCombat()) bigActive.skip();   // apanhou durante a lendária: guarda na hora
	}, { replay: false });
} catch (error) { console.error('[CartaCelebra] combate', error); }
const botOn = () => { try { return !!UIManager.getComponent('BotWindow')?.isOn?.(); } catch { return false; } };
const holdsForCombat = () => prefs.wait && !botOn();
const inCombat = () => holdsForCombat() && Date.now() - lastHit < CALM;

// ---------------------------------------------------------------- fila, rajada, caixas, Esc
let token = 0, bigActive = null, calmTimer = 0;
const queue = [];
const isMvp = it => !it.fan && it.tier === 'mvp';
const bestOf = list => list.reduce((b, e) => RANK[e.tier] > RANK[b.tier] ? e : b, list[0]);
function clearStage() {
	bigEl.innerHTML = ''; curTop?.remove(); curTop = null; emit = null; bigActive = null;
	if (legPaused) { legPaused = false; Notify.pause(false); }
}
function finishBig(my) {
	if (my !== token) return;
	clearStage();
	setTimeout(next, 450);
}
/** Esc: some na hora; o resto da fila vira aviso compacto. */
function closeNow() {
	if (!bigActive) return false;
	token++;
	clearStage(); P = [];
	for (const it of queue.splice(0)) {
		if (it.pin) it.pin.remove();
		if (it.combo) mini({ tier: 'mvp', card: it.combo.name, art: it.combo.arts[0] }, 'Combo completo no Álbum');
		else if (it.fan) mini(bestOf(it.fan), `${it.fan.map(e => shortName(e.card)).join(', ')} · na mochila`, null, it.fan.length);
		else mini(it, 'na mochila');
	}
	return true;
}
(globalThis.__escapeLayers ||= []).push({ isOpen: () => !!bigActive, close: closeNow });
function next() {
	if (bigActive) return;
	const i = queue.findIndex(it => !(isMvp(it) && inCombat()));
	if (i < 0) { watchCalm(); return; }
	const [it] = queue.splice(i, 1);
	if (it.pin) { const pin = it.pin; it.pin = null; anim(pin, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 }).finished.then(() => pin.remove()); }
	playBig(it);
}
/** Lendária guardada: confere a calma a cada meio segundo. */
function watchCalm() {
	if (calmTimer || !queue.length) return;
	calmTimer = setInterval(() => {
		if (!queue.length) { clearInterval(calmTimer); calmTimer = 0; return; }
		if (!bigActive && !inCombat()) { clearInterval(calmTimer); calmTimer = 0; next(); }
	}, 500);
}
function playBig(it) {
	ensure(); size();
	return (it.combo ? playCombo(it.combo) : it.fan ? playFan(it.fan, it.meta) : isMvp(it) ? playMvp(it) : playBanner(it)).catch(error => { console.error('[CartaCelebra]', error); finishBig(token); });
}
function enqueue(it) { if (bigActive || queue.length) { queue.push(it); next(); } else playBig(it); }
function single(ev) {
	if (ev.src === 'market') { mini(ev, `Comprada no Mercado Central · ${ev.isNew ? 'falta no Álbum' : albumTxt(ev)}`); return; }
	if (ev.tier !== 'mvp' && complete(ev)) { mini(ev, `+1 na mochila · ${albumTxt(ev)}`); return; }
	if (isMvp(ev) && inCombat()) {
		ev.pin = mini(ev, 'Guardada: toca quando a luta acabar', () => {
			const i = queue.indexOf(ev);
			if (i < 0 || bigActive) return;
			queue.splice(i, 1);
			ev.pin?.remove(); ev.pin = null;
			playBig(ev);
		});
		queue.push(ev); watchCalm();
		return;
	}
	enqueue(ev);
}
function route(list, meta) {
	const mvps = list.filter(isMvp), rest = list.filter(e => !isMvp(e));
	const fan = () => { if (rest.length === 1) single(rest[0]); else if (rest.length) enqueue({ fan: rest, meta }); };
	if (meta?.finale) { fan(); mvps.forEach(single); } else { mvps.forEach(single); fan(); }
}
let batch = [], batchTimer = 0, batchStart = 0;
function receive(ev) {
	chatLine(ev);
	if (prefs.mode === 'chat') return;
	if (prefs.mode === 'new' && complete(ev)) return;   // "só o que o Álbum ainda pede"
	ensure();
	if (ev.src === 'box') { boxAdd(ev); return; }
	if (ev.src === 'market') { single(ev); return; }
	if (!batch.length) batchStart = performance.now();
	batch.push(ev);
	clearTimeout(batchTimer);
	batchTimer = setTimeout(() => { const list = batch; batch = []; route(list, { kicker: 'Várias cartas de uma vez' }); },
		Math.max(0, Math.min(BATCH, BATCH_MAX - (performance.now() - batchStart))));
}
let sess = null;
function boxAdd(ev) {
	if (!sess) {
		const t = el('div', 'tally', `<div class="hd"><b></b><span class="n">×0</span></div><small></small><div class="th"></div>`);
		Notify.slot('cmini').prepend(t);
		anim(t, [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 300 });
		sess = { box: ev.box, list: [], el: t, timer: 0 };
	}
	const s = sess;
	s.list.push(ev);
	if (ev.box !== s.box) s.box = 'caixas';
	const news = s.list.filter(e => e.isNew).length, best = bestOf(s.list);
	s.el.className = 'tally ' + (best.tier === 'normal' ? '' : STYLE[best.tier]);
	s.el.querySelector('.hd b').textContent = `Abrindo ${s.box}`;
	s.el.querySelector('.n').textContent = '×' + s.list.length;
	s.el.querySelector('small').textContent = `${s.list.length} ${s.list.length > 1 ? 'cartas' : 'carta'}${news ? ` · ${news} ${news > 1 ? 'novas' : 'nova'}` : ''}${best.tier === 'mvp' ? ' · tem MVP!' : ''}`;
	const th = s.el.querySelector('.th'), im = new Image();
	if (ev.art) im.src = ev.art;
	im.className = (ev.tier === 'normal' ? '' : STYLE[ev.tier]) + (ev.isNew ? ' nw' : '');
	th.append(im);
	while (th.children.length > 10) th.firstChild.remove();
	anim(im, [{ opacity: 0, transform: 'translateY(-10px) scale(1.4)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 260, easing: 'cubic-bezier(.2,1.4,.4,1)' });
	setTimeout(() => { if (im.isConnected) { const p = center(im); burst(p.x, p.y, ev.tier === 'normal' ? 8 : 26, PAL[STYLE[ev.tier]], ev.tier === 'normal' ? 1.8 : 3.2); } }, 60);
	if (ev.tier === 'normal') play('tick', s.list.length); else play('mini');
	clearTimeout(s.timer);
	s.timer = setTimeout(() => endSession(s), BOX_IDLE);
}
function endSession(s) {
	if (sess === s) sess = null;
	anim(s.el, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-8px)' }], { duration: 300 }).finished.then(() => s.el.remove());
	route(s.list, { kicker: `${s.list.length}× ${s.box}`, finale: true });
}
async function hold(ms, my, st) { for (let t = 0; t < ms && !st.skip; t += 100) { await wait(100); if (my !== token) return false; } return my === token; }

// ---------------------------------------------------------------- MVP: lendária
async function playMvp(ev) {
	const my = ++token, st = { skip: false };
	clearStage(); P = [];
	bigActive = { tier: 'mvp', skip: () => { st.skip = true; } };
	if (!legPaused) { legPaused = true; Notify.pause(true); }   // nada fica por cima da lendária
	const vig = el('div', 'vignette'), flash = el('div', 'flash'), stage = el('div', 'stage');
	const kicker = el('div', 'kicker', kickerOf(ev));
	const title = el('div', 'title'); title.style.fontSize = '62px';
	title.innerHTML = `<span class="txt">${spans('CARTA LENDÁRIA')}</span><span class="shine" aria-hidden="true">CARTA LENDÁRIA</span>`;
	const { w, c, f } = card(ev, 'gold');
	const rays = el('div', 'rays'), rays2 = el('div', 'rays b'), halo = el('div', 'halo'), ring = el('div', 'ring'), ring2 = el('div', 'ring');
	w.prepend(halo, rays, rays2); w.append(ring, ring2);
	const sl = seal(ev); w.append(sl);
	const name = el('div', 'name', esc(ev.card));
	const ribbon = el('div', 'ribbon', esc(ev.src === 'box' ? `Saiu de ${ev.box}` : ev.src === 'frag' ? 'Fragmentos das Caçadas' : ev.src === 'bounty' ? 'Bounty Marker' : `Dropada por ${ev.mob}`));
	const chips = el('div', 'chips', chipsOf(ev));
	const hint = el('div', 'hint', 'clique na carta para guardar · Esc fecha');
	stage.append(kicker, title, w, name, ribbon, chips, hint);
	bigEl.append(vig, flash, stage);
	c.addEventListener('click', () => { st.skip = true; });
	play('gold');
	anim(vig, [{ opacity: 0 }, { opacity: 1 }], { duration: 350 });
	anim(flash, [{ opacity: 0 }, { opacity: 0.8 }, { opacity: 0 }], { duration: 700 });
	anim(c, [{ transform: 'translateY(-520px) rotateX(25deg) scale(.7)' }, { transform: 'translateY(0) rotateX(0) scale(1)' }], { duration: 520, delay: 50, easing: 'cubic-bezier(.55,0,1,.45)' });
	await wait(570); if (my !== token) return;
	anim(stage, [{ translate: '0 0' }, { translate: '-7px 4px' }, { translate: '6px -5px' }, { translate: '-4px 3px' }, { translate: '0 0' }], { duration: 400, easing: 'linear', fill: 'none' });
	const cc = center(w);
	anim(ring, [{ transform: 'scale(.4)', opacity: 1 }, { transform: 'scale(3.4)', opacity: 0 }], { duration: 750, easing: 'cubic-bezier(.2,.7,.3,1)' });
	anim(ring2, [{ transform: 'scale(.3)', opacity: 0.8 }, { transform: 'scale(5)', opacity: 0 }], { duration: 1100, delay: 90, easing: 'cubic-bezier(.2,.7,.3,1)' });
	anim(halo, [{ opacity: 0, transform: 'scale(.5)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 600 });
	anim(rays, [{ opacity: 0, transform: 'rotate(0) scale(.6)' }, { opacity: 1, transform: 'rotate(40deg) scale(1)' }], { duration: 900 });
	anim(rays2, [{ opacity: 0, transform: 'rotate(0) scale(.6)' }, { opacity: 0.9, transform: 'rotate(-30deg) scale(1)' }], { duration: 900 });
	burst(cc.x, cc.y + 120 * KM, 40, PAL.gold, 4.5);
	await wait(330); if (my !== token) return;
	anim(c, [{ transform: 'rotateY(0) scale(1)' }, { transform: 'rotateY(90deg) scale(1.12)', offset: 0.5 }, { transform: 'rotateY(180deg) scale(1)' }], { duration: 560, easing: 'cubic-bezier(.4,0,.2,1)' });
	await wait(280); if (my !== token) return;
	anim(flash, [{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0 }], { duration: 650 });
	burst(cc.x, cc.y, 140, PAL.gold, 9);
	emit = { x: cc.x, y: cc.y + 150 * KM, w: 260 * KM, pal: PAL.gold, rate: 2 }; run();
	anim(rays, [{ transform: 'rotate(40deg)', opacity: 1 }, { transform: 'rotate(100deg)', opacity: 1 }], { duration: 6000, easing: 'linear' });
	anim(rays2, [{ transform: 'rotate(-30deg)', opacity: 0.9 }, { transform: 'rotate(-75deg)', opacity: 0.9 }], { duration: 6000, easing: 'linear' });
	await wait(300); if (my !== token) return;
	f.classList.add('foil');
	anim(kicker, [{ opacity: 0, letterSpacing: '.9em' }, { opacity: 1, letterSpacing: '.38em' }], { duration: 600 });
	[...title.querySelectorAll('.ch')].forEach((s, i) => anim(s, [{ opacity: 0, transform: 'scale(2.6) translateY(-6px)', filter: 'blur(6px)' }, { opacity: 1, transform: 'scale(1)', filter: 'blur(0)' }], { duration: 320, delay: i * 38, easing: 'cubic-bezier(.2,1.4,.4,1)' }));
	await wait(14 * 38 + 200); if (my !== token) return;
	title.classList.add('run-shine');
	anim(name, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 450 });
	await wait(180); if (my !== token) return;
	anim(ribbon, [{ opacity: 0, transform: 'scaleX(.2)' }, { opacity: 1, transform: 'scaleX(1)' }], { duration: 420, easing: 'cubic-bezier(.2,1.3,.4,1)' });
	await wait(200); if (my !== token) return;
	anim(chips, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 400 });
	await wait(250); if (my !== token) return;
	stamp(sl);
	// a partir daqui o clique vale (atraso contra clique acidental); o "apanhou" pode ter chegado antes
	const early = st.skip;
	c.classList.add('ready'); anim(hint, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
	st.skip = early && inCombat();
	if (!await hold(prefs.dLeg * 1000, my, st)) return;
	emit = null;
	[kicker, title, name, ribbon, chips, hint, sl].forEach(e => anim(e, [{ opacity: getComputedStyle(e).opacity }, { opacity: 0 }], { duration: 300 }));
	[rays, rays2, halo].forEach(e => anim(e, [{ opacity: getComputedStyle(e).opacity }, { opacity: 0 }], { duration: 500 }));
	anim(vig, [{ opacity: 1 }, { opacity: 0 }], { duration: 800 });
	if (legPaused) { legPaused = false; Notify.pause(false); }
	await flyTo(w, 'gold', my, KM);
	landBag('gold', ev.qty > 1 ? `+${ev.qty}` : '+1', my);
	await wait(700); finishBig(my);
}

// ---------------------------------------------------------------- chefe e comum: faixa no topo
async function playBanner(ev) {
	const style = STYLE[ev.tier], boss = ev.tier === 'boss';
	const my = ++token, st = { skip: false };
	clearStage(); P = [];
	bigActive = { tier: ev.tier, skip: () => { st.skip = true; } };
	const top = el('div', 'top'), banner = el('div', 'banner ' + style), { w, c, f } = card(ev, style), text = el('div', 'text');
	const kicker = el('div', 'kicker ' + style, kickerOf(ev)), label = boss ? 'CARTA DE CHEFE' : 'CARTA RARA';
	const title = el('div', 'title ' + style); title.style.fontSize = boss ? '30px' : '25px';
	title.innerHTML = `<span class="txt">${spans(label)}</span><span class="shine" aria-hidden="true">${label}</span>`;
	const name = el('div', 'name ' + style, esc(ev.card)), chips = el('div', 'chips ' + style, chipsOf(ev)), hint = el('div', 'hint', 'clique na carta · Esc fecha');
	const sl = ev.isNew ? seal(ev, 'sm') : null;
	if (sl) w.append(sl);
	text.append(kicker, title, name, chips); banner.append(w, text, hint); top.append(banner);
	Notify.slot('carta').append(top); curTop = top;
	c.addEventListener('click', () => { st.skip = true; });
	play(style);
	anim(banner, [{ opacity: 0, transform: 'translateY(-40px) scale(.96)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.4,1)' });
	anim(c, [{ transform: 'translateX(-60px) rotateZ(-14deg) rotateY(0)' }, { transform: 'translateX(0) rotateZ(0) rotateY(0)' }], { duration: 380, delay: 80 });
	await wait(460); if (my !== token) return;
	anim(c, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(180deg)' }], { duration: 480, easing: 'cubic-bezier(.4,0,.2,1)' });
	await wait(250); if (my !== token) return;
	const cc = center(w);
	burst(cc.x, cc.y, boss ? 70 : 45, PAL[style], boss ? 5.5 : 4.2);
	emit = { x: cc.x, y: cc.y + 40 * Notify.k(), w: 60 * Notify.k(), pal: PAL[style], rate: 1 }; run();
	setTimeout(() => { if (my === token) emit = null; }, boss ? 1600 : 1100);
	banner.classList.add('sweep'); f.classList.add('foil');
	anim(kicker, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
	[...title.querySelectorAll('.ch')].forEach((s, i) => anim(s, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 260, delay: i * 25 }));
	await wait(450); if (my !== token) return;
	title.classList.add('run-shine');
	anim(name, [{ opacity: 0, transform: 'translateX(-8px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 350 });
	anim(chips, [{ opacity: 0 }, { opacity: 1 }], { duration: 350, delay: 150 });
	if (sl) setTimeout(() => { if (my === token) stamp(sl); }, 250);
	await wait(300); if (my !== token) return;
	c.classList.add('ready'); anim(hint, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
	st.skip = false;
	if (!await hold((prefs.dFaixa + (boss ? 0.5 : 0)) * 1000, my, st)) return;
	emit = null;
	anim(text, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
	anim(hint, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
	if (sl) anim(sl, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
	const fly = flyTo(w, style, my, Notify.k());
	anim(banner, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-20px)' }], { duration: 450, delay: 250 });
	await fly;
	landBag(style, ev.qty > 1 ? `+${ev.qty}` : '+1', my);
	await wait(500); finishBig(my);
}

// ---------------------------------------------------------------- várias: leque
async function playFan(list, meta) {
	const best = bestOf(list), style = STYLE[best.tier];
	const my = ++token, st = { skip: false };
	clearStage(); P = [];
	bigActive = { tier: 'fan', skip: () => { st.skip = true; } };
	const shown = list.slice().sort((a, b) => RANK[b.tier] - RANK[a.tier] || (b.isNew - a.isNew)).slice(0, 10);
	const order = [];
	shown.forEach((e, i) => (i % 2 ? order.push(e) : order.unshift(e)));   // a melhor no meio
	const total = list.reduce((n, e) => n + e.qty, 0);
	const news = list.filter(e => e.isNew).length, bosses = list.filter(e => e.tier === 'boss').length;
	const top = el('div', 'top'), banner = el('div', `banner fan ${style}`), head = el('div', 'head');
	const kicker = el('div', 'kicker ' + style, esc(meta?.kicker || 'Várias cartas de uma vez')), label = `${total} CARTAS`;
	const title = el('div', 'title ' + style); title.style.fontSize = '30px';
	title.innerHTML = `<span class="txt">${spans(label)}</span><span class="shine" aria-hidden="true">${label}</span>`;
	const extra = list.length - shown.length;
	const sub = el('div', 'sub', [news ? `${news} ${news > 1 ? 'novas' : 'nova'} no Álbum` : 'nenhuma nova', bosses ? `${bosses} de chefe` : '', extra > 0 ? `+${extra} fora da fileira` : '', 'todas na mochila'].filter(Boolean).join(' · '));
	head.append(kicker, title, sub);
	const row = el('div', 'fanrow');
	row.style.setProperty('--cw', order.length > 6 ? '70px' : '92px');
	const items = order.map(ev => {
		const cw = card(ev, STYLE[ev.tier]);
		if (ev.tier !== 'normal') cw.w.classList.add('hl');
		const tg = el('div', 'tg', esc(shortName(ev.card)));
		cw.w.append(tg);
		if (ev.isNew) { const s = seal(ev, 'xs'); cw.w.append(s); cw.seal = s; }
		row.append(cw.w);
		return Object.assign(cw, { ev, tg });
	});
	const hint = el('div', 'hint', 'clique numa carta · Esc fecha');
	banner.append(head, row, hint); top.append(banner);
	Notify.slot('carta').append(top); curTop = top;
	items.forEach(it => it.c.addEventListener('click', () => { st.skip = true; }));
	play(style);
	anim(banner, [{ opacity: 0, transform: 'translateY(-40px) scale(.96)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.4,1)' });
	// a entrada anima o contêiner, não o card3d: opacidade animada no elemento 3D desliga o 3D e a carta não vira
	items.forEach((it, i) => anim(it.w, [{ translate: '0 -40px', rotate: '-10deg', opacity: 0 }, { translate: '0 0', rotate: '0deg', opacity: 1 }], { duration: 300, delay: 120 + i * 50, fill: 'backwards' }));
	anim(kicker, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 150 });
	[...title.querySelectorAll('.ch')].forEach((s, i) => anim(s, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 260, delay: 200 + i * 25 }));
	await wait(120 + items.length * 50 + 250); if (my !== token) return;
	const flips = items.slice().sort((a, b) => RANK[a.ev.tier] - RANK[b.ev.tier]);   // a melhor vira por último
	for (let i = 0; i < flips.length; i++) {
		const it = flips[i];
		anim(it.c, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(180deg)' }], { duration: 360, easing: 'cubic-bezier(.4,0,.2,1)' });
		setTimeout(() => {
			if (my !== token) return;
			const p = center(it.w), t = it.ev.tier;
			burst(p.x, p.y, t === 'normal' ? 14 : 50, PAL[STYLE[t]], t === 'normal' ? 2.6 : 5);
			it.f.classList.add('foil');
			anim(it.tg, [{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
			if (it.seal) stamp(it.seal);
			play('flip', i, t);
		}, 180);
		await wait(it.ev.tier === 'normal' ? 150 : 320); if (my !== token) return;
	}
	title.classList.add('run-shine'); banner.classList.add('sweep');
	anim(sub, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
	await wait(300); if (my !== token) return;
	items.forEach(it => it.c.classList.add('ready'));
	anim(hint, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
	st.skip = false;
	if (!await hold((prefs.dFaixa + 0.5) * 1000 + list.length * 60, my, st)) return;
	anim(head, [{ opacity: 1 }, { opacity: 0 }], { duration: 300 });
	anim(hint, [{ opacity: 1 }, { opacity: 0 }], { duration: 200 });
	items.forEach(it => { it.tg.style.opacity = 0; if (it.seal) it.seal.style.opacity = 0; });
	const flights = items.map((it, i) => wait(i * 70).then(() => flyTo(it.w, STYLE[it.ev.tier], my, Notify.k(), 700)));
	anim(banner, [{ opacity: 1 }, { opacity: 0 }], { duration: 400, delay: 300 + items.length * 70 });
	await Promise.all(flights);
	landBag(style, `+${total}`, my);
	await wait(500); finishBig(my);
}

// ---------------------------------------------------------------- combo completo (#629)
/** O depósito fechou a última carta de um combo do Álbum: faixa dourada com as cartas do combo, bônus e "Ativar agora". */
async function playCombo(cb) {
	const style = 'gold', album = () => UIManager.getComponent('AlbumWindow');
	const my = ++token, st = { skip: false };
	clearStage(); P = [];
	bigActive = { tier: 'combo', skip: () => { st.skip = true; } };
	const top = el('div', 'top'), banner = el('div', `banner fan combo ${style}`), head = el('div', 'head');
	const kicker = el('div', 'kicker ' + style, '✦ &nbsp;Combo de cartas&nbsp; ✦'), label = 'COMBO COMPLETO';
	const title = el('div', 'title ' + style); title.style.fontSize = '30px';
	title.innerHTML = `<span class="txt">${spans(label)}</span><span class="shine" aria-hidden="true">${label}</span>`;
	const name = el('div', 'name ' + style, esc(cb.name));
	const sub = el('div', 'sub', esc(cb.bonus || 'Bônus próprio do combo'));
	head.append(kicker, title, name, sub);
	const row = el('div', 'fanrow');
	row.style.setProperty('--cw', cb.cards.length > 6 ? '64px' : '84px');
	const items = cb.cards.map((id, i) => {
		const cw = card({ art: cb.arts[i] }, style), tg = el('div', 'tg', esc(shortName(itemName(id))));
		cw.w.append(tg); row.append(cw.w);
		return Object.assign(cw, { tg });
	});
	const acts = el('div', 'cacts'), state = el('span', 'cstate', cb.on ? 'Já está ativo: o bônus vale agora' : 'Ative para o bônus valer');
	if (!cb.on) {
		const go = el('button', 'cgo', 'Ativar agora');
		go.addEventListener('click', async () => {
			go.disabled = true; st.hold = true;
			try {
				await album()?.activateCombo?.(cb.id);
				go.remove(); state.textContent = 'Ativado: o bônus já vale';
				const p = center(state); burst(p.x, p.y, 30, PAL.gold, 3.6); play('mini');
			} catch (error) { go.disabled = false; state.textContent = error?.message || 'Não ativou.'; }
			st.hold = false;
		});
		acts.append(go);
	}
	const open = el('button', 'copen', 'Ver no Álbum');
	open.addEventListener('click', () => { st.skip = true; album()?.openCombos?.(); });
	acts.append(open, state);
	const hint = el('div', 'hint', 'clique numa carta · Esc fecha');
	banner.append(head, row, acts, hint); top.append(banner);
	Notify.slot('carta').append(top); curTop = top;
	items.forEach(it => it.c.addEventListener('click', () => { st.skip = true; }));
	play(style);
	anim(banner, [{ opacity: 0, transform: 'translateY(-40px) scale(.96)' }, { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 420, easing: 'cubic-bezier(.2,1.2,.4,1)' });
	items.forEach((it, i) => anim(it.w, [{ translate: '0 -40px', rotate: '-10deg', opacity: 0 }, { translate: '0 0', rotate: '0deg', opacity: 1 }], { duration: 300, delay: 120 + i * 60, fill: 'backwards' }));
	anim(kicker, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 150 });
	[...title.querySelectorAll('.ch')].forEach((s, i) => anim(s, [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 260, delay: 200 + i * 25 }));
	await wait(120 + items.length * 60 + 250); if (my !== token) return;
	for (let i = 0; i < items.length; i++) {
		const it = items[i];
		anim(it.c, [{ transform: 'rotateY(0)' }, { transform: 'rotateY(180deg)' }], { duration: 340, easing: 'cubic-bezier(.4,0,.2,1)' });
		setTimeout(() => {
			if (my !== token) return;
			const p = center(it.w);
			burst(p.x, p.y, 18, PAL.gold, 3);
			it.f.classList.add('foil');
			anim(it.tg, [{ opacity: 0 }, { opacity: 1 }], { duration: 250 });
			play('flip', i, 'boss');
		}, 170);
		await wait(200); if (my !== token) return;
	}
	// todas viradas: o combo "fecha" com uma explosão no meio da fileira
	const rc = center(row);
	burst(rc.x, rc.y, 90, PAL.gold, 6);
	emit = { x: rc.x, y: rc.y + 30 * Notify.k(), w: 120 * Notify.k(), pal: PAL.gold, rate: 1 }; run();
	setTimeout(() => { if (my === token) emit = null; }, 1600);
	title.classList.add('run-shine'); banner.classList.add('sweep');
	anim(name, [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 350 });
	anim(sub, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 150 });
	anim(acts, [{ opacity: 0 }, { opacity: 1 }], { duration: 400, delay: 250 });
	await wait(350); if (my !== token) return;
	items.forEach(it => it.c.classList.add('ready'));
	anim(hint, [{ opacity: 0 }, { opacity: 1 }], { duration: 400 });
	st.skip = false;
	// tempo da faixa + folga para ler os bônus e decidir; com o mouse em cima ou ativando, espera
	for (let t = 0; t < (prefs.dFaixa + 3) * 1000 || st.hold || banner.matches(':hover');) {
		if (st.skip) break;
		await wait(100); if (my !== token) return;
		if (!st.hold && !banner.matches(':hover')) t += 100;
	}
	emit = null;
	anim(banner, [{ opacity: 1 }, { opacity: 0, transform: 'translateY(-20px)' }], { duration: 450 });
	await wait(500); finishBig(my);
}

// ---------------------------------------------------------------- compacto
function mini(ev, sub, onGo, n) {
	ensure();
	const style = STYLE[ev.tier], m = el('div', 'mini ' + style);
	m.innerHTML = `<img><div><b>${n ? `${n} cartas` : esc(ev.card)}</b><small>${esc(sub)}</small></div>`;
	if (ev.art) m.querySelector('img').src = ev.art;
	if (onGo) { const b = el('button', 'go', '▶ Ver agora'); b.addEventListener('click', onGo); m.append(b); }
	const box = Notify.slot('cmini');
	box.append(m);
	while (box.querySelectorAll('.mini').length > 3) box.querySelector('.mini').remove();
	play('mini');
	anim(m, [{ opacity: 0, transform: 'translateY(-14px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 350 });
	setTimeout(() => { if (m.isConnected) { const p = center(m.querySelector('img')); burst(p.x, p.y, 16, PAL[style], 2.4); } }, 120);
	if (!onGo) Notify.life(m, prefs.dMini, null, { bar: false });   // some sozinho; para na lendária e com o mouse em cima
	return m;
}

/** Saiu do jogo (seleção de personagem, login, queda): nada fica pendurado. */
function reset() {
	token++; bigActive = null; queue.length = 0; batch = []; clearTimeout(batchTimer);
	if (sess) { clearTimeout(sess.timer); sess = null; }
	clearInterval(calmTimer); calmTimer = 0; P = []; emit = null; curTop = null; legPaused = false;
	if (host) { host.remove(); host = null; root = null; }
	Notify.reset();
}
try {
	const api = Runtime.scope('carta-celebra-saida').api;
	api.on('exit', reset, { replay: false });
	api.on('connection', c => { if (c.status !== 'connected') reset(); }, { replay: false });
} catch (error) { console.error('[CartaCelebra] saída', error); }

// ---------------------------------------------------------------- entrada
/** "<carta> <tier> <fonte> <ref> <base> <mine> <abates> <no Álbum> <meta> <nova> <qtd>" -> evento com nome e arte. */
async function parse(text) {
	const [id, tier, src, ref, base, mine, kills, have, need, fresh, qty] = String(text).trim().split(/\s+/);
	const ev = {
		id: +id, tier: TIER[+tier] || 'normal', src, ref: +ref || 0, base: +base || 0, mine: +mine || 0, kills: +kills || 0,
		alb: +have || 0, need: Math.max(1, +need || 1), isNew: fresh === '1', qty: Math.max(1, +qty || 1),
	};
	if (!ev.id) return null;
	ev.card = itemName(ev.id);
	ev.mob = ev.ref && ['drop', 'mvp', 'steal'].includes(src) ? mobName(ev.ref) : '';
	ev.box = src === 'box' && ev.ref ? itemName(ev.ref) : '';
	ev.art = await Promise.race([cardArt(ev.id).catch(() => ''), wait(1500).then(() => '')]);
	return ev;
}
let chain = Promise.resolve();
function serverEvent(text) {
	// em ordem de chegada, mesmo com a arte demorando mais para uma carta
	chain = chain.then(() => parse(text)).then(ev => { if (ev) receive(ev); }).catch(error => console.error('[CartaCelebra]', error));
}

/** "<id> <ativo 0|1> <cartas a,b,c> <bônus tipo:valor,...|-> <nome...>" (#629) -> combo com nome, artes e bônus em texto. */
async function parseCombo(text) {
	const [id, on, cards, bonus, ...name] = String(text).trim().split(/\s+/);
	const list = String(cards || '').split(',').map(Number).filter(Boolean);
	if (!+id || !list.length) return null;
	const album = UIManager.getComponent('AlbumWindow');
	const arts = await Promise.all(list.map(c => Promise.race([cardArt(c).catch(() => ''), wait(1500).then(() => '')])));
	return { id: +id, on: on === '1', cards: list, arts, name: name.join(' ') || 'Combo', bonus: bonus && bonus !== '-' ? album?.comboBonusText?.(bonus) || '' : '' };
}
function receiveCombo(cb) {
	const text = `✦ Combo completo! ${cb.name}${cb.bonus ? ` (${cb.bonus})` : ''}${cb.on ? '' : ' · ative no Álbum'}`;
	try { ChatBox.addText(text, ChatBox.TYPE.BLUE, ChatBox.FILTER.PUBLIC_LOG, '#ffd88a', false, { channel: 'loot' }); } catch { /* chat ainda não montado */ }
	if (prefs.mode === 'chat') return;
	ensure();
	enqueue({ combo: cb });
}
function comboEvent(text) {
	chain = chain.then(() => parseCombo(text)).then(cb => { if (cb) receiveCombo(cb); }).catch(error => console.error('[CartaCelebra] combo', error));
}

/** Prévia pelo Esc → Celebração de cartas: mesmas peças, dados de exemplo. */
const SAMPLES = {
	normal: [['4035 1 drop 1068 1 1 312 0 10 1 1']],
	boss: [['4054 2 drop 1096 1 1 1204 1 3 0 1']],
	mvp: [['4147 3 drop 1039 10 10 37 0 1 1 1']],
	multi: [['4035 1 drop 1068 1 1 1891 4 10 0 1', 0], ['4001 1 drop 1002 1 1 22014 0 10 1 1', 120], ['4054 2 drop 1096 1 1 1205 1 3 0 1', 260]],
	box: [['4001 1 box 616 0 0 0 3 10 0 1', 0], ['4002 1 box 616 0 0 0 0 10 1 1', 650], ['4003 1 box 616 0 0 0 1 10 0 1', 1300], ['4047 2 box 616 0 0 0 0 3 1 1', 1950], ['4004 1 box 616 0 0 0 6 10 0 1', 2600]],
};
function test(kind) {
	if (kind === 'combo') {   // prévia: não grava nada, "Ativar agora" só funciona com um combo de verdade
		chain = chain.then(() => parseCombo('0 0 4035,4001,4054 0:10,7:5 Combo de exemplo')).then(cb => { if (cb) { ensure(); enqueue({ combo: { ...cb, id: 0 } }); } });
		return;
	}
	const list = SAMPLES[kind] || [];
	// a prévia não grava nada e não passa pelo filtro de modo
	for (const [line, at = 0] of list) setTimeout(() => {
		chain = chain.then(() => parse(line)).then(ev => {
			if (!ev) return;
			ensure();
			if (ev.src === 'box') boxAdd(ev);
			else {
				if (!batch.length) batchStart = performance.now();
				batch.push(ev); clearTimeout(batchTimer);
				batchTimer = setTimeout(() => { const l = batch; batch = []; route(l, { kicker: 'Várias cartas de uma vez' }); }, BATCH);
			}
		});
	}, at);
}

const comp = new GUIComponent('CartaCelebra', '');
comp.render = () => '<div></div>';
comp.needFocus = false;
comp.escapeManaged = false;
comp.serverEvent = serverEvent;
comp.comboEvent = comboEvent;
comp.test = test;
comp.prefs = prefs;
comp.isBusy = () => !!bigActive;
export default UIManager.addComponent(comp);
