/** Provisional wordmark: "ajeita" with an ochre diamond as the dot of the "i" (DESIGN_SYSTEM §1). */
export function Wordmark({ size = 28, inverse = false }: { size?: number; inverse?: boolean }) {
  const ink = inverse ? 'var(--color-text-inverse)' : 'var(--color-primary)';
  return (
    <span
      aria-label="Ajeita"
      role="img"
      style={{
        fontFamily: 'var(--font-display)',
        fontWeight: 700,
        fontSize: size,
        letterSpacing: '-0.04em',
        color: ink,
        display: 'inline-flex',
        alignItems: 'baseline',
        lineHeight: 1,
      }}
    >
      <span aria-hidden>aje</span>
      <span aria-hidden style={{ position: 'relative', display: 'inline-block' }}>
        ı
        <svg
          viewBox="0 0 10 10"
          width={size * 0.26}
          height={size * 0.26}
          style={{
            position: 'absolute',
            left: '50%',
            top: -size * 0.08,
            transform: 'translateX(-50%)',
          }}
        >
          <rect
            x="1.5"
            y="1.5"
            width="7"
            height="7"
            rx="1.2"
            transform="rotate(45 5 5)"
            fill="var(--color-accent)"
          />
        </svg>
      </span>
      <span aria-hidden>ta</span>
    </span>
  );
}
