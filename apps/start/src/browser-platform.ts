// Base UI calls Object.hasOwn directly.
if (typeof Object.hasOwn !== 'function') {
  Object.defineProperty(Object, 'hasOwn', {
    configurable: true, writable: true,
    value: function hasOwn(object: object, key: PropertyKey) {
      return Object.prototype.hasOwnProperty.call(object, key)
    },
  })
}
