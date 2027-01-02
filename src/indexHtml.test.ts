/* @vitest-environment jsdom */
import { describe, expect, it } from 'vitest'
import indexHtml from '../index.html?raw'

describe('index.html', () => {
  it('links the favicon so Vite can add the GitHub Pages base path', () => {
    // Without the link, browsers request /favicon.ico from the domain root,
    // which does not exist when the app is served from /<repo>/.
    const doc = new DOMParser().parseFromString(indexHtml, 'text/html')
    const icon = doc.querySelector('link[rel="icon"]')
    expect(icon?.getAttribute('href')).toBe('/favicon.ico')
  })
})
