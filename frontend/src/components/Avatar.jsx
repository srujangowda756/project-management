import { getInitials } from '../constants'

const AVATAR_PALETTE = [
  '#6366f1',
  '#0ea5e9',
  '#10b981',
  '#f59e0b',
  '#ec4899',
  '#8b5cf6',
  '#14b8a6',
]

function pickColor(seed) {
  if (!seed) return AVATAR_PALETTE[0]
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) % AVATAR_PALETTE.length
  }
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length]
}

export default function Avatar({ user, size = 28 }) {
  if (!user) return null
  if (user.profile_photo_thumb_url) {
    return (
      <img
        src={user.profile_photo_thumb_url}
        alt={user.name}
        title={user.name}
        className="avatar-img"
        style={{ width: size, height: size }}
      />
    )
  }

  return (
    <span
      className="avatar-fallback"
      title={`${user.name}${user.email ? ` (${user.email})` : ''}`}
      style={{
        width: size,
        height: size,
        fontSize: Math.max(10, Math.round(size * 0.4)),
        backgroundColor: pickColor(user.id || user.name),
      }}
    >
      {getInitials(user.name)}
    </span>
  )
}
