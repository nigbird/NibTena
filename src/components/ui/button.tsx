import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/** The one filled call-to-action style, shared by every portal. */
const gold =
  "bg-gradient-to-br from-[hsl(46_95%_76%)] to-[hsl(41_88%_62%)] text-[hsl(28_45%_16%)] font-semibold shadow-sm shadow-[hsl(40_80%_50%/0.25)] transition-all hover:from-[hsl(44_93%_69%)] hover:to-[hsl(38_85%_55%)] hover:shadow-md hover:shadow-[hsl(40_80%_45%/0.30)] active:scale-[0.99]"

/** Plain gold for everyday buttons. Flat, so a `bg-…` class (e.g. a red Delete) can replace it. */
const flatGold =
  "bg-[hsl(44_92%_70%)] text-[hsl(28_45%_16%)] font-semibold shadow-sm hover:bg-[hsl(41_88%_62%)]"

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: flatGold,
        primary: flatGold,
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
        accent: gold,
        brand: gold,
        brandOutline: "border border-border bg-card text-foreground transition-colors hover:border-[hsl(40_80%_60%)] hover:bg-[hsl(43_90%_70%/0.18)] hover:text-[hsl(28_45%_20%)]",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 px-3",
        lg: "h-11 px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
