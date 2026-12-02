import { goalFraction } from '@/domain/activity'

/**
 * Pierścień dzisiejszego postępu wobec celu dziennego — odpowiednik pierścienia
 * z karty „Twoja nauka” wersji okienkowej. Po osiągnięciu celu robi się zielony.
 */
export function GoalRing({ done, goal, size = 84 }: { done: number; goal: number; size?: number }) {
  const frac = goalFraction(done, goal)
  const radius = 34
  const circumference = 2 * Math.PI * radius
  const reached = frac >= 1
  return (
    <svg
      viewBox="0 0 84 84"
      width={size}
      height={size}
      role="img"
      aria-label={`Dziś ${done} z ${goal} odpowiedzi`}
      className="shrink-0"
    >
      <circle cx="42" cy="42" r={radius} fill="none" stroke="var(--color-track)" strokeWidth="10" />
      {frac > 0 ? (
        <circle
          cx="42"
          cy="42"
          r={radius}
          fill="none"
          stroke={reached ? 'var(--color-ok-500)' : 'var(--color-brand-500)'}
          strokeWidth="10"
          strokeDasharray={`${frac * circumference} ${circumference}`}
          transform="rotate(-90 42 42)"
        />
      ) : null}
      <text x="42" y="42" textAnchor="middle" className="fill-brand-900 text-[19px] font-semibold">
        {done}
      </text>
      <text x="42" y="56" textAnchor="middle" className="fill-faint text-[10px]">
        z {goal}
      </text>
    </svg>
  )
}
