import AppMenu from '@/components/AppMenu'
import PushProvider from '@/components/PushProvider'

// Home and the group pages share the menu in the top corner and this device's
// notification setting.
export default function GroupLayout({ children }: LayoutProps<'/group'>) {
  return (
    <PushProvider>
      <AppMenu />
      {children}
    </PushProvider>
  )
}
