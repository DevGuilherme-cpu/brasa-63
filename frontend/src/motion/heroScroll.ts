import { useEffect, useRef, useState } from 'react';
import { stepAt } from './steps';

/** A camada em destaque sai da rolagem pura; o GSAP só move a câmera e, se não baixar, nada do texto se perde. */
export function useHeroScroll() {
  const section = useRef<HTMLElement>(null);
  const [step, setStep] = useState(-1);
  useEffect(() => {
    const measure = () => {
      if (!section.current) return;
      const { top, height } = section.current.getBoundingClientRect();
      setStep(stepAt(-top / (height - innerHeight)));
    };
    measure();
    addEventListener('scroll', measure, { passive: true });
    addEventListener('resize', measure);
    return () => {
      removeEventListener('scroll', measure);
      removeEventListener('resize', measure);
    };
  }, []);
  useEffect(() => {
    let stop: (() => void) | undefined;
    let mounted = true;
    // O GSAP mede a página ao começar: chega depois do primeiro desenho, para não segurar a abertura.
    import('./heroTimeline')
      .then(({ heroTimeline }) => {
        if (mounted && section.current) stop = heroTimeline(section.current);
      })
      .catch(() => {});
    return () => {
      mounted = false;
      stop?.();
    };
  }, []);
  return { section, step };
}
