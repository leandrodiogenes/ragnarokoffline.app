/**
 * Ícones do ataque básico (o client não tem): 24x24 no estilo dos ícones de skill, um por tipo de arma.
 * Gerado de docs/dps/skills/basico_*.png (docs/dps/gerar_basico.py). Não editar à mão.
 */
export const BASIC_ICONS = {
	espada: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAABNklEQVR4nGNkgAIlMZH/DFQE9169YQTRYOLDiQVUNRwGBCwSGFlgLr95dA8DtYGSmMh/FmSByM4dVDE400mNwc5UCcxGsQAswAeRIBZ8+fKOgePfBzD7B5MAnA03jxKXfoEavvfCLTDf2UANQw0TtQxfvWEXVnVM1DJ8RkMOOIgotuALCYaTbMEXEg0nyYIvZBhOtAVfyDQcpwV/Pt0DY0oNx+uD7X26YEs4KDAcZ0YD5WbPostgS9ic1sLTOKmG4/QBKFhABoEs+bUvmGzDsVoAMhwEQEHjoAaxxJ9vJtg36OUM2T6AGQ4DjiWP4UFGqiUYFoAMABkEAgdufYAHCyzIqOIDECjPkMUQ+8EkQHI8YE1FyC7lICPccVoAqomoDVigtT+4XoZVc9QCILPBrQoQoFWzBQBug8YOREvuxQAAAABJRU5ErkJggg==',
	arco: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAABiUlEQVR4nGNkgAIlMZH/DFQE9169YQTRYOLDiQVUNRwGBCwSGFlgLr95dA8DPhDZuYNhebkHAykAZDYLuiG4QImXCl55ZJDppMZgZ6oEZqNYABbgg0jAwJ9P98CG92y7w3Du2gkGM4soFPkvX97B2Rz/PmBYxoTPJciGo1uMbjgI7L1wC0MNCzUMP3ruFJh2NlAjzgekuhwfwBlEZ+68wSr+BYvhv/YFg13/g0mAsAUg1zuoCTAcuPUBq+vRwf4eWQbHkscMuADeSEYG2FwOMxyUerC5nmgLvpBpOFEWfKHAcIIWUGo4QQvQwcsdqSQZjtUCUMoBpSBQSkLO+iCXi3vMJslwrBbAgsVERQTFcMeSxwxGWhYkGY7VAhAAGQLKxaDcjBzmoMKOVIC1LAIZtsHKiIHd5TfDzzWsJAcLXh/ADAcBkOEBx86BfYKtKCbbByBDQZaAaBCABRcoDjgosQBUE8HAToYvKPyebbdQ+ERbAK39wfUyrJrDBvDJ4QIgs8GtChCgVbMFACyByjjeT76GAAAAAElFTkSuQmCC',
	punho: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAYAAADgdz34AAABMElEQVR4nGNkgAIlMZH/DFQE9169YQTRYOLDiQVUNRwGBCwSGFlgLr95dA8DtYGSmMh/FmSByM4dVDE400mNwc5UCcxGsQAswAeRIBZ8+fIOhc/x7wMKn4k8N2I3HBvA8AEy+PPpHn7dTAIELWDCZ/ixdT1gDALY2OjBQZIFxAIOApYQtODEngN42YR8QtACCxcHgmx8lrBQ4npiAF4LYK48huxaNLZVUAlDX5YP7SK5D4/hBC0gNiiKpm1h+IEjT7DgzKFMAmCNfVgiFdkB+AzHagFy9gdpBFuS5YPVN4QMx+kDZPADasn2Pl0Ucc+iywQNJ8oCGNh74DkDOYBoC5wdJFH4PZvekGcBrhzpWXQZQ4yYwo4FvSaiNmCB1v7gehlWzVELgMwGtypAgFbNFgDATIavXZ54fwAAAABJRU5ErkJggg==',
};

/** Arma do personagem (view da arma) → desenho: arco para arco/arma de fogo/instrumento/chicote, punho sem arma, espada no resto. */
export function basicIcon(weapon) {
	const w = Number(weapon) || 0;
	if (w === 0 || w === 12) return BASIC_ICONS.punho;   // sem arma, soqueira
	if (w === 11 || w === 13 || w === 14 || (w >= 17 && w <= 21)) return BASIC_ICONS.arco;
	return BASIC_ICONS.espada;
}
