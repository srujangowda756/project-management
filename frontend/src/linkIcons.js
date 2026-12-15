import { FileText, GitBranch, Globe, Link2, Palette, Server, Shield } from 'lucide-react'

export function getLinkTypeIcon(name) {
  const key = (name || '').toLowerCase()
  if (
    key.includes('front') ||
    key.includes('web') ||
    key.includes('app') ||
    key.includes('stag') ||
    key.includes('live')
  ) {
    return Globe
  }
  if (key.includes('back') || key.includes('api') || key.includes('server')) {
    return Server
  }
  if (key.includes('repo') || key.includes('git')) {
    return GitBranch
  }
  if (key.includes('doc') || key.includes('wiki') || key.includes('spec')) {
    return FileText
  }
  if (key.includes('admin') || key.includes('dash')) {
    return Shield
  }
  if (key.includes('design') || key.includes('figma') || key.includes('ui')) {
    return Palette
  }
  return Link2
}

export function formatLinkHost(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    const path = parsed.pathname && parsed.pathname !== '/' ? parsed.pathname : ''
    return `${parsed.host}${path}`
  } catch {
    return rawUrl
  }
}
