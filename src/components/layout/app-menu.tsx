"use client";

import { useState } from "react";
import { Menu, Plus } from "lucide-react";
import { SignOutIcon } from "@/components/icons";
import { SidebarNav } from "@/components/layout/sidebar-nav";
import { Button } from "@/components/ui/button";
import { LinkButton } from "@/components/ui/link-button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { signOut } from "@/features/auth/actions";
import type { SetupItem } from "@/features/setup/types";

/**
 * The three-line button beside the logo, for screens too narrow for the sidebar. It pops out
 * the same navigation, with New Post and Sign out.
 */
export function AppMenu({
  username,
  badges,
  setup,
}: {
  username: string | null;
  badges?: Record<string, React.ReactNode>;
  setup?: SetupItem[];
}) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon-lg"
            className="-ml-2 size-11 text-maroon-900"
            aria-label="Open menu"
          />
        }
      >
        <Menu className="size-6" aria-hidden="true" />
      </SheetTrigger>
      <SheetContent
        side="left"
        className="gap-0 bg-surface p-0 data-[side=left]:w-72"
        // Choosing any link closes the menu, including the page already open.
        onClick={(event) => {
          if (event.target instanceof Element && event.target.closest("a")) setOpen(false);
        }}
      >
        <SheetHeader className="h-16 shrink-0 justify-center border-b border-border px-5 py-0">
          <SheetTitle className="font-display text-lg font-semibold text-maroon-900">
            Menu
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto px-3 py-3">
          <SidebarNav username={username} badges={badges} setup={setup} />
        </div>
        <div className="shrink-0 space-y-2 border-t border-border p-4">
          <LinkButton href="/#composer" className="h-11 w-full rounded-xl text-[0.95rem]">
            <Plus className="size-4.5" aria-hidden="true" />
            New Post
          </LinkButton>
          <form action={signOut}>
            <Button type="submit" variant="ghost" className="h-11 w-full rounded-xl text-maroon-900">
              <SignOutIcon className="size-4.5" aria-hidden="true" />
              Sign out
            </Button>
          </form>
        </div>
      </SheetContent>
    </Sheet>
  );
}
