import { createContext } from 'preact'
import { useContext } from 'preact/hooks'

export const AppCtx = createContext(null)
export const useApp = () => useContext(AppCtx)
