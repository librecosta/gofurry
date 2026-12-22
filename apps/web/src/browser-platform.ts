import { throwIfAborted } from './request-signal'

// Base UI and the router's serializer call Object.hasOwn directly.
if (typeof Object.hasOwn !== 'function') {
  Object.defineProperty(Object, 'hasOwn', {
    configurable: true, writable: true,
    value: function hasOwn(object: object, key: PropertyKey) {
      return Object.prototype.hasOwnProperty.call(object, key)
    },
  })
}

// TanStack Start checks the signal when invoking a server function in the browser.
if (typeof AbortSignal.prototype.throwIfAborted !== 'function') {
  Object.defineProperty(AbortSignal.prototype, 'throwIfAborted', {
    configurable: true, writable: true,
    value: function (this: AbortSignal) { throwIfAborted(this) },
  })
}
