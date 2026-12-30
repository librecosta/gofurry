import { createFileRoute } from '@tanstack/react-router'
import { legacy } from '../main/account/location'

export const Route = createFileRoute('/{-$language}/my-reviews')({ beforeLoad: legacy('reviews') })
