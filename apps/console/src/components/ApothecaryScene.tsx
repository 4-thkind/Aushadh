import { useRef, type PointerEvent } from 'react';

/** An original, decorative CSS sculpture. It contains no medicine or inventory data. */
export function ApothecaryScene() {
  const scene = useRef<HTMLDivElement>(null);
  function move(event: PointerEvent<HTMLDivElement>) {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    scene.current?.style.setProperty(
      '--scene-x',
      `${((event.clientX - bounds.left) / bounds.width - 0.5) * 12}deg`,
    );
    scene.current?.style.setProperty(
      '--scene-y',
      `${((event.clientY - bounds.top) / bounds.height - 0.5) * -10}deg`,
    );
  }
  return (
    <div
      className="apothecary-scene"
      aria-hidden="true"
      onPointerMove={move}
      onPointerLeave={() => {
        scene.current?.style.setProperty('--scene-x', '0deg');
        scene.current?.style.setProperty('--scene-y', '0deg');
      }}
    >
      <div className="scene-grid" />
      <div className="scene-caption">
        <span>THE ART OF A CORRECT RECORD</span>
        <span>औषध / 01</span>
      </div>
      <div className="sculpture" ref={scene}>
        <div className="sculpture-disc" />
        <div className="orbit-line orbit-one" />
        <div className="orbit-line orbit-two" />
        <div className="blister-pack">
          <div className="foil-grain" />
          <div className="foil-top">
            <b>AUSHADH</b>
            <span>KEEP THE TRACE.</span>
          </div>
          <div className="blister-grid">
            {Array.from({ length: 6 }, (_, index) => (
              <div className="blister-pocket" key={index}>
                <div className={'sculpted-pill pill-' + index} />
              </div>
            ))}
          </div>
          <div className="foil-bottom">
            <span>WORDS → RECORDS</span>
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
        <div className="loose-capsule">
          <div />
          <span />
        </div>
        <div className="scene-pin">
          <span />
          SOURCE ATTACHED
        </div>
        <svg className="scene-spark" viewBox="0 0 80 80">
          <path d="M40 0 47 28 73 11 53 35 80 40 53 47 69 72 46 53 40 80 33 52 9 69 27 46 0 40 27 33 10 9 34 28Z" />
        </svg>
      </div>
      <div className="scene-axis">
        <span>INPUT</span>
        <i />
        <span>EVIDENCE</span>
      </div>
    </div>
  );
}
