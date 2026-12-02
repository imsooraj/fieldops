import { render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import WarrantyDate from '../src/features/directory/components/WarrantyDate'
import GoogleRouteMap from '../src/features/scheduling/components/GoogleRouteMap'
import { EmbeddedRouteMap, type RouteMapProps } from '../src/features/scheduling/components/RouteMap'
import type { RouteStop } from '../src/features/scheduling/route-types'

const stop = (id: string, latitude: number): RouteStop => ({
  assignmentId: id,
  workOrderId: id,
  title: `Job ${id}`,
  status: 'ASSIGNED',
  priority: 'HIGH',
  customerName: 'Acme',
  siteId: id,
  siteName: `Site ${id}`,
  address: '1 Road',
  scheduledStart: '2030-01-01T09:00:00Z',
  scheduledEnd: '2030-01-01T10:00:00Z',
  latitude,
  longitude: 76,
  legKm: 1,
  legMinutes: 2,
  lateByMinutes: null,
})

const props: RouteMapProps = {
  base: { latitude: 10, longitude: 76 },
  stops: [stop('a', 11), stop('b', 12)],
  geometry: null,
  connect: true,
  selectedId: '',
  onSelect: () => undefined,
}

const src = () => new URL(screen.getByTitle("Map of the day's route").getAttribute('src')!)

describe('route map without an API key', () => {
  it('shows the whole route and says the distances are not this path', () => {
    render(<EmbeddedRouteMap {...props} />)

    expect(src().searchParams.get('saddr')).toBe('10,76')
    expect(src().searchParams.get('daddr')).toBe('11,76 to:12,76')
    expect(screen.getByText(/straight-line estimates, not the length/)).toBeInTheDocument()
  })

  it('shows only the chosen stop', () => {
    render(<EmbeddedRouteMap {...props} selectedId="b" />)

    expect(src().searchParams.get('q')).toBe('12,76')
  })
})

describe('route map with the Maps JavaScript API', () => {
  afterEach(() => vi.unstubAllGlobals())

  // A stand-in for Google's objects that records what the component asks for.
  function fakeGoogle() {
    const markers: { title: string; label?: string; icon?: { fillColor: string }; click?: () => void }[] = []
    const lines: { strokeOpacity: number }[] = []
    const opened: string[] = []
    let content = ''

    vi.stubGlobal('google', {
      maps: {
        Map: class {
          setCenter() {}
          setZoom() {}
          getZoom() { return 10 }
          panTo() {}
          fitBounds() {}
        },
        Marker: class {
          record: (typeof markers)[number]
          constructor(options: { title: string }) {
            this.record = { title: options.title }
            markers.push(this.record)
          }
          setMap() {}
          setLabel(label: { text: string }) { this.record.label = label.text }
          setIcon(icon: { fillColor: string }) { this.record.icon = icon }
          setZIndex() {}
          getPosition() { return { lat: 0, lng: 0 } }
          addListener(_: string, handler: () => void) { this.record.click = handler }
        },
        Polyline: class {
          constructor(options: { strokeOpacity: number }) { lines.push(options) }
          setMap() {}
        },
        InfoWindow: class {
          setContent(element: HTMLElement) { content = element.textContent ?? '' }
          open() { opened.push(content) }
          close() {}
        },
        LatLngBounds: class { extend() {} },
        SymbolPath: { CIRCLE: 0 },
      },
    })

    return { markers, lines, opened }
  }

  it('numbers the stops, dashes an estimate and syncs the selection both ways', async () => {
    const google = fakeGoogle()
    const onSelect = vi.fn()
    const view = render(
      <GoogleRouteMap {...props} onSelect={onSelect} apiKey="test" onFail={() => undefined} />,
    )

    await waitFor(() => expect(google.markers).toHaveLength(3))
    expect(google.markers.map((m) => m.label)).toEqual(['★', '1', '2'])
    expect(google.lines[0]!.strokeOpacity).toBe(0)

    google.markers[2]!.click!()
    expect(onSelect).toHaveBeenCalledWith('b')

    view.rerender(
      <GoogleRouteMap {...props} selectedId="b" onSelect={onSelect} apiKey="test" onFail={() => undefined} />,
    )
    await waitFor(() => expect(google.opened.at(-1)).toContain('Job b'))
    expect(google.markers.filter((m) => m.icon?.fillColor === '#b45309')).toHaveLength(1)
  })
})

describe('WarrantyDate', () => {
  it('marks only past warranties as expired', () => {
    const { rerender } = render(<WarrantyDate value="2000-01-01" />)
    expect(screen.getByText('expired')).toBeInTheDocument()

    rerender(<WarrantyDate value="2999-01-01" />)
    expect(screen.queryByText('expired')).not.toBeInTheDocument()
  })
})
