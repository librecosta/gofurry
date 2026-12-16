import { createContext } from 'react'

export type UnlockRequest = (trigger: HTMLButtonElement, destination?: URL) => void
export const ContentAccess = createContext<UnlockRequest | null>(null)
export const RestrictedActions = createContext(false)
