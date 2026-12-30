import { createFileRoute } from '@tanstack/react-router'
import { legacy } from '../main/account/location'

export const Route = createFileRoute('/{-$language}/contributions')({ beforeLoad: legacy('contributions') })
