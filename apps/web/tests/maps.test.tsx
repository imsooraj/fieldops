import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { directionsUrl, embedUrl, placeFrom } from '../src/components/ui/google-maps'
import MapButton from '../src/components/ui/MapDialog'

const places = [
  { label: 'Base', query: '10,76' },
  { label: 'First', query: '10.1,76.1' },
  { label: 'Last', query: '10.2,76.2' },
]
const params = (url: string) => Object.fromEntries(new URL(url).searchParams)

describe('Google Maps addresses', () => {
  it('shows one place as a pin', () => {
    expect(params(embedUrl(places.slice(0, 1), ''))).toEqual({ q: '10,76', z: '16', output: 'embed' })
    expect(params(embedUrl(places.slice(0, 1), 'k'))).toEqual({ key: 'k', q: '10,76' })
  })

  it('keeps the visit order for a route', () => {
    expect(params(embedUrl(places, ''))).toEqual({
      saddr: '10,76',
      daddr: '10.1,76.1 to:10.2,76.2',
      output: 'embed',
    })
    expect(params(embedUrl(places, 'k'))).toEqual({
      key: 'k',
      origin: '10,76',
      destination: '10.2,76.2',
      waypoints: '10.1,76.1',
      mode: 'driving',
    })
    expect(directionsUrl(places)).toBe('https://www.google.com/maps/dir/10%2C76/10.1%2C76.1/10.2%2C76.2')
  })

  it('falls back to the address when a site has no coordinates', () => {
    expect(placeFrom('HQ', { latitude: null }, '1 Road, Kochi').query).toBe('1 Road, Kochi')
    expect(placeFrom('HQ', { latitude: 0, longitude: 0 }, 'x').query).toBe('0,0')
  })
})

describe('MapButton', () => {
  it('opens the map inside the app and closes it again', async () => {
    render(<MapButton title="Site map" places={places.slice(0, 1)} />)
    expect(screen.queryByTitle('Site map')).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'View map' }))
    expect(screen.getByTitle('Site map').getAttribute('src')).toContain('output=embed')

    await userEvent.click(screen.getByLabelText('Close'))
    expect(screen.queryByTitle('Site map')).not.toBeInTheDocument()
  })
})
