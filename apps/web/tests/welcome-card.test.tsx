import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'

import WelcomeCard from '../src/features/dashboard/components/WelcomeCard'
import { attentionLine, greetingFor } from '../src/features/dashboard/welcome'
import type { DashboardSummary } from '../src/features/dashboard/types/dashboard'

const summary = {
  totalWorkOrders: 17,
  overdueCount: 1,
  upcomingCount: 4,
  pendingReviewCount: 2,
} as DashboardSummary

describe('welcome card', () => {
  it('greets by time of day', () => {
    expect([greetingFor(8), greetingFor(13), greetingFor(21)]).toEqual([
      'Good morning',
      'Good afternoon',
      'Good evening',
    ])
  })

  it('summarises what needs attention', () => {
    expect(attentionLine(summary, false)).toBe(
      'You have 1 overdue job, 4 visits in the next 7 days, 2 reports waiting for review.',
    )
    expect(attentionLine({ ...summary, overdueCount: 0, upcomingCount: 0, pendingReviewCount: 0 }, false)).toBe(
      'Everything is on track.',
    )
  })

  it('shows the name, role and organisation, and hides job creation from technicians', () => {
    const view = (role: 'ADMIN' | 'TECHNICIAN') => (
      <MemoryRouter>
        <WelcomeCard
          name="Asha Menon"
          role={role}
          organization="Acme Services"
          summary={summary}
          now={new Date(2026, 11, 2, 9)}
        />
      </MemoryRouter>
    )
    const { unmount } = render(view('ADMIN'))
    expect(screen.getByRole('heading', { name: 'Good morning, Asha' })).toBeInTheDocument()
    expect(screen.getByText('Acme Services')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'New work order' })).toBeInTheDocument()
    unmount()

    render(view('TECHNICIAN'))
    expect(screen.queryByRole('link', { name: 'New work order' })).toBeNull()
    expect(screen.getByText('Assigned to me')).toBeInTheDocument()
  })
})
