import { createContext, useContext } from "react"

/**
 * How much of the stage the scrolly cards cover, in px from each side. The stage itself
 * fills the viewport; its content should centre on the free space between the insets.
 * Scrolly measures the cards and provides this; outside a Scrolly it is zero.
 */
export interface StageInsets {
  left: number
  right: number
}

export const StageInsetsContext = createContext<StageInsets>({ left: 0, right: 0 })

export const useStageInsets = () => useContext(StageInsetsContext)
