
import * as React from "react"

import { cn } from "@/lib/utils"

export interface TextareaProps
  extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const Textarea = React.forwardRef<HTMLTextAreaElement, TextareaProps>(
  ({ className, ...props }, ref) => {
    return (
      <textarea
        className={cn(
          "flex min-h-[80px] w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
        // 22.061 (Salem, miniPatch: "i cant read what i write cause the font is the same color as background"): form controls don't inherit a
        // colour without Tailwind Preflight, so typed text came out dark on the dark box. White text and caret, like the Input box (input.tsx).
        style={{ color: '#ffffff', caretColor: '#ffffff', ...props.style }}
      />
    )
  }
)
Textarea.displayName = "Textarea"

export { Textarea }
