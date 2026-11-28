import * as matchers from '@testing-library/jest-dom/matchers'
import { cleanup } from '@testing-library/react'
import { afterEach, expect } from 'vitest'

// Extend the expect of the running Vitest: a hoisted copy may differ.
expect.extend(matchers)

// jsdom does not implement the dialog element's modal methods.
HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.open = true
}

afterEach(cleanup)
