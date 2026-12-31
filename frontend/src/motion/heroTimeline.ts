import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

/** A rolagem move a câmera. O 3D, as imagens e as palavras leem --eleva e --giro (stage.css). */
export function heroTimeline(section: HTMLElement) {
  const context = gsap.context(() => {
    gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
      // Sobe para mostrar o corte das camadas de cima e desce até a altura da mesa para a carne e o pão.
      gsap
        .timeline({
          scrollTrigger: { trigger: section, start: 'top top', end: 'bottom bottom', scrub: 0.6 },
          defaults: { ease: 'sine.inOut' },
        })
        .to('.cena', { '--eleva': 0.32, duration: 0.34 }, 0.06)
        .to('.cena', { '--eleva': 0.05, duration: 0.42 }, 0.42)
        .to('.cena', { '--eleva': 0.14, duration: 0.14 }, 0.84)
        .to('.cena', { '--giro': 4.4, duration: 0.92, ease: 'none' }, 0.06);
    });
  }, section);
  return () => context.revert();
}
