/** Durante a troca de página o navegador entrega o clique à raiz, não ao botão. Aqui ele encerra a animação e chega ao alvo. */
export function clickThrough() {
  let pressed = false;
  // A transição pode acabar entre apertar e soltar: vale o momento em que apertou.
  const onDown = (event: PointerEvent) => {
    pressed = false;
    if (event.target !== document.documentElement) return;
    for (const animation of document.getAnimations()) {
      if (!(animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) continue;
      pressed = true;
      animation.finish();
    }
  };
  const onClick = (event: MouseEvent) => {
    if (!pressed || event.target !== document.documentElement) return;
    pressed = false;
    // A página nova só volta a receber cliques depois que o navegador desmonta a transição.
    let tries = 10;
    const deliver = () => {
      const target = document.elementFromPoint(event.clientX, event.clientY);
      if (target instanceof HTMLElement && target !== document.documentElement) {
        target.closest<HTMLElement>('a, button, input')?.focus();
        target.click();
      } else if (tries-- > 0) requestAnimationFrame(deliver);
    };
    requestAnimationFrame(deliver);
  };
  addEventListener('pointerdown', onDown);
  addEventListener('click', onClick);
  return () => {
    removeEventListener('pointerdown', onDown);
    removeEventListener('click', onClick);
  };
}
