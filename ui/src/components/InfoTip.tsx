import { Info } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

/** Small "i" that explains a setting on hover or keyboard focus. */
export function InfoTip({ text, label }: { text: string; label: string }) {
  return (
    <TooltipProvider delayDuration={100}>
      <Tooltip>
        <TooltipTrigger
          type="button"
          aria-label={`Giải thích: ${label}`}
          className="text-muted-foreground hover:text-foreground inline-grid size-5 place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <Info className="size-3.5" />
        </TooltipTrigger>
        <TooltipContent side="top" className="block max-w-72 text-left leading-relaxed">
          {text}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
