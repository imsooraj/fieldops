import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { AccountMenu, SectionTabs } from '../src/layouts/NavigationMenu'
import { menuFor, sectionOf } from '../src/layouts/navigation-model'

const names = (role: Parameters<typeof menuFor>[0]) =>
  menuFor(role).sections.map((section) => [section.name, section.pages.map((page) => page.label)])

describe('menu structure', () => {
  it('splits main categories and their pages, with Settings apart', () => {
    expect(names('ADMIN')).toEqual([
      ['Work', ['Dashboard', 'Work Orders', 'Dispatch Board', 'Schedule', 'Review Queue']],
      ['Directory', ['Customers', 'Sites', 'Assets']],
      ['Operations', ['Maintenance', 'Checklists', 'Inventory', 'Analytics']],
      ['Administration', ['User Management']],
    ])
    expect(menuFor('ADMIN').settings?.label).toBe('Settings')
  })

  it('shows each role only what it may open', () => {
    expect(names('TECHNICIAN')).toEqual([
      ['Work', ['Dashboard', 'Work Orders', 'Schedule']],
      ['Operations', ['Inventory']],
    ])
    expect(names('CUSTOMER')).toEqual([['Work', ['Your service']]])
    expect(menuFor('MANAGER').settings).toBeUndefined()
  })

  it('finds the category of a nested page', () => {
    expect(sectionOf('/app/assets/123')).toBe('Directory')
    expect(sectionOf('/app/admin/settings')).toBe('Administration')
    expect(sectionOf('/app/notifications')).toBeUndefined()
  })
})

describe('SectionTabs', () => {
  it('opens the first page of each category and marks the current one', () => {
    render(
      <MemoryRouter>
        <SectionTabs sections={menuFor('ADMIN').sections} active="Directory" />
      </MemoryRouter>,
    )

    expect(screen.getByRole('link', { name: 'Operations' })).toHaveAttribute('href', '/app/maintenance')
    expect(screen.getByRole('link', { name: 'Directory' })).toHaveAttribute('aria-current', 'true')
  })
})

describe('AccountMenu', () => {
  it('offers the profile and sign out from the avatar', async () => {
    const signOut = vi.fn()
    render(
      <MemoryRouter>
        <AccountMenu name="Field Admin" role="ADMIN" signingOut={false} onSignOut={signOut} />
      </MemoryRouter>,
    )
    const user = userEvent.setup()
    expect(screen.queryByRole('link', { name: 'My profile' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Account menu' }))
    expect(screen.getByRole('link', { name: 'My profile' })).toHaveAttribute('href', '/app/profile')
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(signOut).toHaveBeenCalledOnce()
  })
})
