/**
 * Alvo do Auto Caça, fixo na tela (#116): sprite, rank, nome, nível e HP do monstro que o bot está atacando.
 * Servidor: "@@event alvo <gid> <monstro> <nível> <mvp> <rank> <faixa 1 a 4> <hp> <hp máximo> <nome>"; HP máximo 0 = rank C
 * ainda não liberado. "@@event alvo 0 <morreu 0|1>" = sem alvo. Posição em ESC → Atalhos da HUD → Alvo do Auto Caça.
 */
import GUIComponent from 'UI/GUIComponent.js';
import UIManager from 'UI/UIManager.js';
import Preferences from 'Core/Preferences.js';
import { el, fmt, mobName } from 'UI/Components/CacadasWindow/CacadasShared.js';
import { bounds, drawMob, loadMob } from 'UI/Components/BestiarioWindow/MobSprite.js';
import { RANKS } from 'UI/Components/BestiarioWindow/BestiarioConta.js';
import { rankColors } from 'Renderer/Entity/MobRank.js';
import HudButtonDock from 'UI/Components/HudButtonDock/HudButtonDock.js';

const WIDTH = 380, HEIGHT = 76, FRAME = 100, HOLD = 1500;   // HOLD: fica na tela depois do alvo, para não piscar
const BANDS = ['', '#c23a34', '#cc7422', '#b59a1f', '#3f9a4b'];
const start = () => ({ top: { x: 0, y: 16 }, bottom: { x: 0, y: 120 } });

const css = `:host{width:${WIDTH}px;height:${HEIGHT}px;pointer-events:none}
#AlvoWidget{width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;gap:12px;padding:8px 14px 8px 8px;background:color-mix(in srgb,var(--ui-bg) 92%,transparent);border:1px solid var(--ui-win-line);border-radius:var(--ui-r-lg);box-shadow:0 4px 14px #0008;transition:opacity .2s;font-family:var(--ui-font)}
#AlvoWidget.off{opacity:0}
#AlvoWidget.mvp{border-color:var(--ui-warn);box-shadow:0 0 0 1px color-mix(in srgb, var(--ui-warn) 40%, transparent),0 4px 14px #0008}
.art{flex:none;box-sizing:border-box;width:60px;height:60px;border-radius:min(6px, var(--ui-r-max, 99px));background:var(--ui-panel);border:1px solid var(--ui-line)}
.info{flex:1;min-width:0}
.top{display:flex;align-items:center;gap:7px;margin-bottom:6px}
.rank{flex:none;box-sizing:border-box;width:19px;height:18px;border:1px solid var(--ui-line);border-radius:min(3px, var(--ui-r-max, 99px));font:bold calc(var(--ui-fs) - 1px)/16px var(--ui-font);text-align:center}
.name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:bold calc(var(--ui-fs) + 2px)/18px var(--ui-font);color:var(--ui-tx)}
.tag{display:none;flex:none;padding:1px 6px;border-radius:min(3px, var(--ui-r-max, 99px));background:var(--ui-ac);color:var(--ui-on-ac);font:bold calc(var(--ui-fs) - 2px)/15px var(--ui-font)}
.mvp .tag{display:block}
.lvl{flex:none;color:var(--ui-tx-2);font:var(--ui-fs)/18px var(--ui-font)}
.bar{position:relative;box-sizing:border-box;height:22px;border:1px solid var(--ui-line);border-radius:min(4px, var(--ui-r-max, 99px));background:var(--ui-panel);overflow:hidden}
.fill{position:absolute;inset:0;transform-origin:0 50%;transition:transform .18s linear,background-color .25s}
.hp{position:absolute;inset:0;font:bold var(--ui-fs)/20px var(--ui-font);text-align:center;color:#fff;text-shadow:0 0 2px #000,0 0 2px #000,0 1px 2px #000;font-variant-numeric:tabular-nums}`;

const prefs = Preferences.get('AlvoWidget', { show: true, edge: 'top', pos: start() }, 1.0);
const widget = new GUIComponent('AlvoWidget', css);
widget.render = () => `<div id="AlvoWidget" class="off"><canvas class="art" width="120" height="120"></canvas><div class="info">
<div class="top"><span class="rank"></span><span class="name"></span><span class="tag">MVP</span><span class="lvl"></span></div>
<div class="bar"><div class="fill"></div><div class="hp"></div></div></div></div>`;
widget.needFocus = false;
widget.mouseMode = GUIComponent.MouseMode.CROSS;

let target = null, art = null, frameTimer = null, hideTimer = null;
const $ = sel => widget.getRoot().querySelector(sel);

function place() {
	if (!widget._host) return;
	const { style } = widget._host, top = prefs.edge === 'top', { x, y } = prefs.pos[prefs.edge];
	style.zIndex = '49';   // atrás de qualquer janela (elas começam em 50)
	style.left = `calc(50% + ${x - WIDTH / 2}px)`;
	style.top = top ? `${y}px` : 'auto';
	style.bottom = top ? 'auto' : `${y + HEIGHT * (widget.scale - 1)}px`;   // a escala cresce para baixo
}
function drawArt() { if (art) drawMob($('.art'), art.mob, { box: art.box, max: 3 }); }
/** Sprite do monstro atual; tenta de novo no próximo aviso se o arquivo ainda não carregou. */
function readArt() {
	const { mob: id } = target;
	if (art?.id === id) return;
	art = null;
	const canvas = $('.art');
	canvas.getContext('2d').setTransform(1, 0, 0, 1, 0, 0);
	canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
	loadMob(id).then(mob => {
		if (!mob || target?.mob !== id) return;
		art = { id, mob, box: bounds(mob, 0) };
		drawArt();
	});
}
function hide() {
	clearTimeout(hideTimer);
	clearInterval(frameTimer);
	hideTimer = frameTimer = target = null;
	if (widget._host) $('#AlvoWidget').classList.add('off');
}
function draw() {
	const t = target, known = t.max > 0, [back, text] = rankColors(t.rank), box = $('#AlvoWidget'), fill = $('.fill');
	box.className = t.mvp ? 'mvp' : '';
	$('.rank').textContent = RANKS[t.rank];
	$('.rank').style.background = back;
	$('.rank').style.color = text;
	$('.name').textContent = t.name;
	$('.lvl').textContent = `Nv. ${t.level}`;
	fill.style.backgroundColor = BANDS[t.band];
	fill.style.transform = `scaleX(${known ? t.hp / t.max : 1})`;
	$('.hp').textContent = known ? `${fmt(t.hp)} / ${fmt(t.max)}` : '?? / ??';
	frameTimer ||= setInterval(drawArt, FRAME);
}
widget.serverEvent = function (line) {
	if (!this.__active || !prefs.show) return;
	const [gid, mob, level, mvp, rank, band, hp, max, ...name] = String(line || '').trim().split(' ');
	if (!+gid) {
		if (!target || hideTimer) return;
		if (+mob) { target.hp = 0; target.band = 1; draw(); }   // aqui o segundo campo é "morreu"
		hideTimer = setTimeout(hide, HOLD);
		return;
	}
	clearTimeout(hideTimer);
	hideTimer = null;
	const own = mobName(+mob);
	target = { mob: +mob, level: +level, mvp: !!+mvp, rank: +rank, band: +band, hp: +hp, max: +max, name: own.startsWith('Monstro #') ? name.join(' ') || own : own };
	readArt();
	draw();
};
// A troca de mapa desmonta a HUD: o alvo antigo não volta com ela.
widget.onAppend = place;
widget.onScale = place;
widget.onRemove = hide;

// ---------------------------------------------------------------- configuração (janela Atalhos da HUD)
function buildSettings() {
	const box = el('div'), grid = el('div', 'grid'), edge = el('select'), show = el('input'), showLabel = el('label', 'check'), reset = el('button', 'reset-target', 'Restaurar este lado');
	const labelled = (text, input) => { const l = el('label'), span = el('span', '', text); l.append(span, input); grid.append(l); return span; };
	const save = () => { prefs.save(); place(); refresh(); };
	const number = (key, min, max) => {
		const input = el('input');
		Object.assign(input, { type: 'number', min, max, step: 10 });
		input.addEventListener('change', () => { prefs.pos[prefs.edge][key] = Math.max(min, Math.min(max, Math.round(Number(input.value) || 0))); save(); });
		return input;
	};
	const x = number('x', -2400, 2400), y = number('y', 0, 1600);
	edge.append(new Option('Topo', 'top'), new Option('Base', 'bottom'));
	edge.addEventListener('change', () => { prefs.edge = edge.value; save(); });
	show.type = 'checkbox';
	show.addEventListener('change', () => { prefs.show = show.checked; if (!prefs.show) hide(); save(); });
	showLabel.append(show, el('span', '', 'Mostrar o alvo do Auto Caça'));
	labelled('Lado da tela', edge);
	labelled('Horizontal (px, 0 = centro)', x);
	const yLabel = labelled('', y);
	reset.addEventListener('click', () => { prefs.pos[prefs.edge] = start()[prefs.edge]; save(); });
	box.append(showLabel, grid, el('p', 'hint', 'Cada lado guarda sua posição. Horizontal negativo vai para a esquerda. Do rank C do Bestiário em diante, o HP do monstro aparece em números.'), reset);
	function refresh() {
		const pos = prefs.pos[prefs.edge];
		show.checked = prefs.show;
		edge.value = prefs.edge;
		x.value = pos.x;
		y.value = pos.y;
		yLabel.textContent = prefs.edge === 'top' ? 'Margem do topo (px)' : 'Margem da base (px)';
	}
	refresh();
	return box;
}
HudButtonDock.addPanel('Alvo do Auto Caça', buildSettings);

export default UIManager.addComponent(widget);
