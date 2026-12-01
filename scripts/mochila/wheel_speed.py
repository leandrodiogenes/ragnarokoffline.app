"""Roda do mouse rola mais por clique nas janelas.

Toda lista rolável de janela passa por UI/WheelSteps.steps(): a barra de rolagem genérica
(Scrollbar.js, todo elemento com overflow auto/scroll: inventário, Mercado, Caçadas, Bot...)
anda 20 px por passo, e as listas por linha (Kafra, chat, lojas, vending) andam uma linha.
Aqui steps() devolve o passo multiplicado por WHEEL_SPEED: 3 = 60 px ou 3 linhas por clique.
Para ajustar, mude WHEEL_SPEED e rode o build.
Idempotente (guarda próprio); falha alto se uma âncora mudar.
"""
import sys

WHEEL_SPEED = 3

GUARD = "Mochila: WHEEL_SPEED"

NEW_STEPS = (
    "/** Mochila: WHEEL_SPEED, steps per wheel notch (the wheel moved too little). */\n"
    f"const WHEEL_SPEED = {WHEEL_SPEED};\n"
    "\n"
    "function steps(event, element) {\n"
    "\treturn _notchSteps(event, element) * WHEEL_SPEED;\n"
    "}\n"
    "\n"
)


def apply(root, rb):
    path = rb / "src/UI/WheelSteps.js"
    raw = path.read_bytes()
    s = path.read_text(encoding="utf-8")
    if GUARD not in s:
        for anchor in ("function steps(event, element) {\n", "/**\n * Scroll `element` by this wheel event"):
            if s.count(anchor) != 1:
                sys.exit(f"wheel_speed: anchor not unique in WheelSteps.js: {anchor!r}")
        s = s.replace("function steps(event, element) {\n", "function _notchSteps(event, element) {\n", 1)
        anchor = "/**\n * Scroll `element` by this wheel event"
        s = s.replace(anchor, NEW_STEPS + anchor, 1)
    path.write_text(s, encoding="utf-8", newline="\r\n" if b"\r\n" in raw else "\n")
    print(f"installed wheel speed x{WHEEL_SPEED} (WheelSteps.steps)")
