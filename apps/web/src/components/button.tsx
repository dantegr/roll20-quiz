import type { ComponentProps } from "react";
import { Slot } from "radix-ui";
import { cva, type VariantProps } from "class-variance-authority";
import { twMerge } from "tailwind-merge";

const buttonVariants = cva("button", {
  variants: { variant: { default: "primary", secondary: "secondary", ghost: "ghost", danger: "danger" } },
  defaultVariants: { variant: "default" },
});
export function Button({ className, variant, asChild, type = "button", ...props }: ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean }) {
  const Component = asChild ? Slot.Root : "button";
  return <Component type={asChild ? undefined : type} className={twMerge(buttonVariants({ variant }), className)} {...props}/>;
}
