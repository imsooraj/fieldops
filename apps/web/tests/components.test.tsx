import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'

import FormDialog from '../src/components/ui/FormDialog'
import { Badge, QueryState } from '../src/components/ui/Page'
import StatusActions from '../src/features/work-orders/components/StatusActions'
import type { WorkOrderDetailDTO } from '../src/features/work-orders/types/work-order'

const wrap = (node: ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>,
  )

const workOrder: WorkOrderDetailDTO = {
  id: 'wo-1',
  title: 'AC service',
  status: 'ASSIGNED',
  priority: 'HIGH',
  availableActions: ['accept'],
}

afterEach(() => vi.unstubAllGlobals())

describe('QueryState', () => {
  it('offers a retry when loading fails', async () => {
    const refetch = vi.fn()
    wrap(
      <QueryState query={{ isPending: false, isError: true, error: new Error('Offline'), refetch }}>
        content
      </QueryState>,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Offline')
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalledOnce()
  })

  it('renders readable status text', () => {
    wrap(<Badge value="IN_PROGRESS" />)
    expect(screen.getByText('in progress')).toBeInTheDocument()
  })
})

describe('FormDialog', () => {
  it('blocks invalid input and reports the field error', async () => {
    const onSubmit = vi.fn()
    wrap(
      <FormDialog
        title="New team"
        fields={[{ name: 'name', label: 'Team name' }]}
        schema={z.object({ name: z.string().min(2, 'Name is too short') })}
        onSubmit={onSubmit}
        onClose={() => undefined}
      />,
    )

    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(await screen.findByText('Name is too short')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await userEvent.type(screen.getByLabelText('Team name'), 'North')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledWith({ name: 'North' }))
  })
})

describe('StatusActions', () => {
  it('shows only server-permitted actions', () => {
    wrap(<StatusActions workOrder={workOrder} />)

    expect(screen.getByRole('button', { name: 'Accept job' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Complete job' })).not.toBeInTheDocument()
  })

  it('disables the button while saving so it cannot be pressed twice', async () => {
    const fetchMock = vi.fn(() => new Promise<Response>(() => undefined))
    vi.stubGlobal('fetch', fetchMock)
    wrap(<StatusActions workOrder={workOrder} />)

    const button = screen.getByRole('button', { name: 'Accept job' })
    await userEvent.click(button)
    await waitFor(() => expect(button).toBeDisabled())
    await userEvent.click(button)

    expect(fetchMock).toHaveBeenCalledOnce()
  })
})
