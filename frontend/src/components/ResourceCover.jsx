import React, { useEffect, useState } from 'react'
import axiosClient from '../api/axiosClient'
import { useAuth } from '../context/AuthContext'

// Django can return an absolute URL behind the dev proxy. Only use its
// cover path, never its host, for requests carrying the access token.
function coverUrl(src) {
  try {
    const { pathname } = new URL(src, window.location.origin)
    if (!/^\/media\/resource_covers\/[^/]+$/.test(pathname)) return null
    return new URL(pathname, new URL(axiosClient.defaults.baseURL, window.location.origin)).href
  } catch {
    return null
  }
}

export default function ResourceCover({ src, fallback, ...props }) {
  const { isAuthenticated, user } = useAuth()
  if (!src) return fallback
  const url = coverUrl(src)
  if (isAuthenticated && !url) return fallback
  return (
    <CoverImage
      key={JSON.stringify([src, isAuthenticated, user?.id])}
      url={url || src}
      authenticated={isAuthenticated}
      fallback={fallback}
      {...props}
    />
  )
}

function CoverImage({ url, authenticated, fallback, alt = '', ...props }) {
  const [image, setImage] = useState(authenticated ? null : url)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!authenticated) return
    const controller = new AbortController()
    let objectUrl
    axiosClient.get(url, {
      responseType: 'blob',
      signal: controller.signal,
      inlineForbidden: true,
    }).then(({ data }) => {
      if (controller.signal.aborted) return
      objectUrl = URL.createObjectURL(data)
      setImage(objectUrl)
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true)
    })
    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [url, authenticated])

  if (failed) return fallback
  return image ? <img {...props} src={image} alt={alt} onError={() => setFailed(true)} /> : null
}
