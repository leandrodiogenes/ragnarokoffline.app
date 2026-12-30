/** O HatEffect_F do client, só o que o EfeitoTela pergunta, sobre a tabela de verdade (efeitos.json, do efeitos.py). */
import T from './efeitos.json';
const foot = (e, k) => [e[`${k}_Left`] || '', e[`${k}_Right`] || ''];
const F = {
	GetEffectType: e => [e.Type ?? (e.hatEffectID ? 1 : 0)], GetHatEffectID: e => [e.hatEffectID || 0], GetHatEfResName: e => [e.resourceFileName], GetHatEfPos: e => [e.hatEffectPos || 0], GetHatEfPosX: e => [e.hatEffectPosX || 0],
	IsRenderBeforeCharacter: e => [!!e.isRenderBeforeCharacter], GetFootprintPngFile: e => foot(e, 'PngFile'), GetFootprintPngScale: () => [5], GetFootprintPngDuration: () => [10], GetFootprintStride: e => [e.Stride ?? 50],
	GetFootprintStrFileBottom: e => foot(e, 'StrFile_Bottom'), GetFootprintStrFileTop: e => foot(e, 'StrFile_Top'), GetFootprintStrScale: e => [e.Scale_Bottom || 0, e.Scale_Top || 0], GetFootprintStrTopHeight: e => [e.Height_Top || 0], GetFootprintStrGap: e => [e.Gap ?? 1],
};
export const callHatScript = (name, _f, [id]) => (T[id] ? F[name](T[id]) : [-1]);
export const isHatEffect = id => !!T[id] && T[id].Type === undefined;
export const whenHatScriptLoaded = fn => fn();
