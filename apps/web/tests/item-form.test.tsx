import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import FormDialog from '../src/components/ui/FormDialog'
import { itemFields, itemSchema } from '../src/features/inspections/item-form'

function open() {
  const onSubmit = vi.fn()
  render(
    <FormDialog
      title="Add question"
      fields={itemFields}
      schema={itemSchema}
      defaultValues={{ responseType: 'YES_NO', isRequired: true, isSafetyCritical: false }}
      onSubmit={onSubmit}
      onClose={() => undefined}
    />,
  )
  const user = userEvent.setup()
  const type = (value: string) => user.selectOptions(screen.getByLabelText('Response type'), value)
  const save = () => user.click(screen.getByRole('button', { name: 'Save' }))

  return { onSubmit, user, type, save }
}

describe('Add question', () => {
  it('shows limits only for number questions', async () => {
    const { type } = open()

    for (const value of ['YES_NO', 'PASS_FAIL', 'TEXT', 'PHOTO']) {
      await type(value)
      expect(screen.queryByLabelText('Minimum')).not.toBeInTheDocument()
      expect(screen.queryByLabelText('Maximum')).not.toBeInTheDocument()
      expect(screen.getByLabelText('Required')).toBeInTheDocument()
      expect(screen.getByLabelText('Safety critical')).toBeInTheDocument()
    }

    await type('NUMBER')
    expect(screen.getByLabelText('Minimum')).toBeInTheDocument()
    expect(screen.getByLabelText('Maximum')).toBeInTheDocument()
  })

  it('forgets limits when the type changes', async () => {
    const { user, type, save, onSubmit } = open()
    await user.type(screen.getByLabelText('Question'), 'Supply temperature')
    await type('NUMBER')
    await user.type(screen.getByLabelText('Minimum'), '5')
    await user.type(screen.getByLabelText('Maximum'), '9')

    await type('TEXT')
    await type('NUMBER')
    expect(screen.getByLabelText('Minimum')).toHaveValue('')
    expect(screen.getByLabelText('Maximum')).toHaveValue('')

    await user.type(screen.getByLabelText('Minimum'), '7')
    await type('TEXT')
    await save()

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({
      responseType: 'TEXT',
      minValue: null,
      maxValue: null,
    })
  })

  it('rejects invalid numbers and a reversed range, then accepts one limit', async () => {
    const { user, type, save, onSubmit } = open()
    await user.type(screen.getByLabelText('Question'), 'Supply temperature')
    await type('NUMBER')

    await user.type(screen.getByLabelText('Minimum'), '12abc')
    await save()
    expect(await screen.findByText('Enter a valid number')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Minimum'))
    await user.type(screen.getByLabelText('Minimum'), '10')
    await user.type(screen.getByLabelText('Maximum'), '2')
    await save()
    expect(await screen.findByText('Maximum cannot be less than minimum')).toBeInTheDocument()
    expect(onSubmit).not.toHaveBeenCalled()

    await user.clear(screen.getByLabelText('Maximum'))
    await user.clear(screen.getByLabelText('Minimum'))
    await user.type(screen.getByLabelText('Minimum'), '-4.5')
    await save()
    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(onSubmit.mock.calls[0]![0]).toMatchObject({ minValue: -4.5, maxValue: null })
  })
})
