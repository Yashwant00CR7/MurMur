// client/src/components/Owl.jsx
import React, { useEffect, useRef } from "react";

/**
 * The MurMur owl, drawn to match the app icon. It blinks, and its eyes follow
 * the pointer. `closed` shuts its eyes; `still` keeps the pupils centred.
 */
const Owl = ({ size = 96, closed = false, still = false, className = "" }) => {
  const svgRef = useRef(null);
  const pupilsRef = useRef(null);

  useEffect(() => {
    if (still || closed) return;
    let frame = 0;
    const follow = (e) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = svgRef.current?.getBoundingClientRect();
        if (!box || !pupilsRef.current) return;
        const dx = e.clientX - (box.left + box.width / 2);
        const dy = e.clientY - (box.top + box.height * 0.4);
        const dist = Math.hypot(dx, dy) || 1;
        const reach = Math.min(6, dist / 24);
        pupilsRef.current.style.transform = `translate(${(dx / dist) * reach}px, ${(dy / dist) * reach}px)`;
      });
    };
    window.addEventListener("pointermove", follow, { passive: true });
    window.addEventListener("pointerdown", follow, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", follow);
      window.removeEventListener("pointerdown", follow);
    };
  }, [still, closed]);

  return (
    <svg ref={svgRef} viewBox="40 28 120 134" width={size} height={size * (134 / 120)} className={className} aria-hidden="true">
      {/* wings, body, belly */}
      <path d="M54 88c-10 26-4 48 26 54V84zM146 88c10 26 4 48-26 54V84z" fill="#4B361F" />
      <path d="M51 36l17 16c20-9 44-9 64 0l17-16v40c0 38-22 72-49 72S51 114 51 76z" fill="#996D41" />
      <path d="M55 44l12 12c-7 4-11 8-12 14zM145 44l-12 12c7 4 11 8 12 14z" fill="#4B361F" />
      <path d="M65 110c20 11 50 11 70 0-6 20-19 35-35 35s-29-15-35-35z" fill="#AC8A66" />
      <path d="M80 122q5 8 10 0M95 122q5 8 10 0M110 122q5 8 10 0M88 131q5 8 10 0M103 131q5 8 10 0" fill="#996D41" />
      {/* face */}
      <circle cx="80" cy="84" r="23" fill="#FDBA7B" />
      <circle cx="120" cy="84" r="23" fill="#FDBA7B" />
      <circle cx="80" cy="84" r="16.5" fill="#fff" />
      <circle cx="120" cy="84" r="16.5" fill="#fff" />
      <g ref={pupilsRef} style={{ transition: "transform 120ms ease-out" }}>
        <circle cx="80" cy="84" r="10" fill="#2E2A33" />
        <circle cx="120" cy="84" r="10" fill="#2E2A33" />
        <circle cx="76.5" cy="80" r="3.4" fill="#fff" />
        <circle cx="116.5" cy="80" r="3.4" fill="#fff" />
      </g>
      {/* eyelids */}
      <g className={closed ? "owl-lids owl-lids-closed" : "owl-lids"}>
        <circle cx="80" cy="84" r="17" fill="#B98150" />
        <circle cx="120" cy="84" r="17" fill="#B98150" />
        <path d="M66 88q14 9 28 0M106 88q14 9 28 0" fill="none" stroke="#4B361F" strokeWidth="2.5" strokeLinecap="round" />
      </g>
      <path d="M92.500 95q7.500-3 15 0c0 6-4 11-7.500 15-3.500-4-7.500-9-7.500-15z" fill="#2E2A33" />
      {/* perch */}
      <rect x="40" y="143" width="120" height="6" rx="3" fill="#FF9124" />
      <path d="M82 141v9M88 140v11M94 141v9M106 141v9M112 140v11M118 141v9" stroke="#4B361F" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
};

export default Owl;
