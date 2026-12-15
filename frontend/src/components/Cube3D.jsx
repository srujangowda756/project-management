export default function Cube3D({ size = 18, variant = 'brand' }) {
  const half = size / 2

  return (
    <span
      className={`cube-3d-wrap ${variant === 'loader' ? 'is-loader' : 'is-brand'}`}
      style={{ '--cube-size': `${size}px`, '--cube-half': `${half}px` }}
      aria-hidden="true"
    >
      <span className="cube-3d">
        <span className="cube-face cube-front" />
        <span className="cube-face cube-back" />
        <span className="cube-face cube-right" />
        <span className="cube-face cube-left" />
        <span className="cube-face cube-top" />
        <span className="cube-face cube-bottom" />
      </span>
      {variant === 'loader' && <span className="cube-shadow" />}
    </span>
  )
}
