import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

/** Rolagem suave só para roda de mouse; no toque, a do aparelho já é melhor. Devolve como desligar. */
export function smoothScroll() {
  const lenis = new Lenis({ lerp: 0.14 });
  const raf = (seconds: number) => lenis.raf(seconds * 1000);
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add(raf);
  gsap.ticker.lagSmoothing(0);
  return {
    /** Ao trocar de página, a inércia da anterior não pode puxar a nova. */
    settle: () => {
      lenis.stop();
      lenis.start();
    },
    destroy: () => {
      gsap.ticker.remove(raf);
      gsap.ticker.lagSmoothing(500, 33);
      lenis.destroy();
    },
  };
}
