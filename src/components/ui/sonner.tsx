"use client"

import * as React from "react"
import { usePathname } from "next/navigation"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, CircleXIcon, Loader2Icon } from "lucide-react"

/**
 * ① 액션 토스트 — 사용자가 누른 버튼의 결과.
 * 화면 중앙 아래, 한 줄 알약 모양, 2.5초 후 자동으로 사라지고 닫기 버튼 없음.
 * 통역사 화면에서는 하단 탭 바로 위에 떠요.
 * (② 시스템 상황 알림은 오른쪽 아래 카드 형태로 별도 컴포넌트에서 처리)
 */
const Toaster = ({ ...props }: ToasterProps) => {
  const interpreter = usePathname().startsWith("/interpreter")
  const tabBarBottom = useTabBarOffset(interpreter)
  const bottom = interpreter && tabBarBottom !== null ? tabBarBottom : 24
  return (
    <Sonner
      offset={{ bottom }}
      mobileOffset={{ bottom }}
      theme="light"
      position="bottom-center"
      duration={2500}
      closeButton={false}
      visibleToasts={3}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4 text-primary" />,
        error: <CircleXIcon className="size-4 text-urgent" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--background)",
          "--normal-text": "var(--foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "9999px",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast !w-fit !inset-x-0 !mx-auto !min-h-0 !py-2 !px-4 !gap-2 !text-[13px] !shadow-sm !whitespace-nowrap",
        },
      }}
      {...props}
    />
  )
}

/** 통역사 화면 하단 탭의 윗선에서 12px 위 (휴대폰 틀 위치가 창 크기에 따라 달라서 직접 잼) */
function useTabBarOffset(enabled: boolean) {
  const [offset, setOffset] = React.useState<number | null>(null)
  React.useEffect(() => {
    if (!enabled) return
    const measure = () => {
      const nav = document.querySelector("[data-interpreter-tabbar]")
      if (!nav) return
      const next = Math.round(window.innerHeight - nav.getBoundingClientRect().top + 12)
      setOffset((prev) => (prev === next ? prev : next))
    }
    // 탭 바가 화면에 붙은 뒤 한 번, 이후 창 크기·휴대폰 틀 크기가 바뀔 때마다
    queueMicrotask(measure)
    window.addEventListener("resize", measure)
    const resize = new ResizeObserver(measure)
    resize.observe(document.body)
    const mutation = new MutationObserver(measure)
    mutation.observe(document.body, { childList: true, subtree: true })
    return () => {
      window.removeEventListener("resize", measure)
      resize.disconnect()
      mutation.disconnect()
    }
  }, [enabled])
  return enabled ? offset : null
}

export { Toaster }
