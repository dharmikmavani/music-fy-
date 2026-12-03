import { useState } from 'react'
import { Users, Shield, User, Mail, UserPlus } from 'lucide-react'
import { useAdminUsers, useUpdateUserRole } from '@/hooks/useAdminUsers'
import { useAuthStore } from '@/stores/authStore'
import { supabase } from '@/lib/supabase'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Modal } from '@/components/ui/Modal'
import { toast } from 'react-hot-toast'
import { useQueryClient } from '@tanstack/react-query'

export function UsersPage() {
  const { data: users, isLoading } = useAdminUsers()
  const { user: currentUser } = useAuthStore()
  const { mutate: updateRole } = useUpdateUserRole()
  const qc = useQueryClient()
  const [showInvite, setShowInvite] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteUsername, setInviteUsername] = useState('')
  const [inviting, setInviting] = useState(false)

  const handleInvite = async () => {
    if (!inviteEmail || !inviteUsername) return
    setInviting(true)
    try {
      // Invite user through Supabase Auth (or instructions provided)
      const { error } = await supabase.auth.signInWithOtp({
        email: inviteEmail,
        options: {
          data: { username: inviteUsername, role: 'listener' },
        },
      })
      if (error) throw error
      toast.success(`Invite instructions / magic link sent to ${inviteEmail}`)
      setShowInvite(false)
      setInviteEmail('')
      setInviteUsername('')
      qc.invalidateQueries({ queryKey: ['admin-users'] })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Failed to send invite')
    } finally {
      setInviting(false)
    }
  }

  return (
    <div className="pb-32 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-brand-text">Member Accounts</h1>
          <p className="text-xs text-brand-muted mt-0.5">{users?.length || 0} registered listeners & administrators</p>
        </div>
        <Button variant="gold" size="sm" onClick={() => setShowInvite(true)}>
          <UserPlus size={16} /> Invite Friend
        </Button>
      </div>

      <div className="glass rounded-2xl overflow-hidden border border-brand-border/60">
        {isLoading ? (
          <div className="p-8 text-center text-brand-muted text-sm">Loading user roster...</div>
        ) : !users?.length ? (
          <div className="flex flex-col items-center justify-center py-20 gap-3 text-brand-muted">
            <Users size={48} className="opacity-40" />
            <p className="font-medium">No registered users found</p>
          </div>
        ) : (
          users.map((u) => (
            <div
              key={u.id}
              className="flex items-center gap-4 p-4 hover:bg-white/5 transition-colors border-b border-brand-border/40 last:border-0"
            >
              <div className="w-10 h-10 rounded-full bg-brand-card border border-brand-border flex items-center justify-center flex-shrink-0">
                <User size={18} className="text-brand-gold" />
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-semibold text-sm text-brand-text truncate">{u.username}</p>
                  {u.id === currentUser?.id && (
                    <span className="text-[10px] bg-brand-gold/15 text-brand-gold px-1.5 py-0.5 rounded font-bold uppercase tracking-wider">You</span>
                  )}
                </div>
                <p className="text-xs text-brand-muted truncate">{u.email}</p>
              </div>

              <div className="flex items-center gap-2.5">
                <select
                  value={u.role}
                  disabled={u.id === currentUser?.id}
                  onChange={(e) => updateRole({ userId: u.id, role: e.target.value as 'admin' | 'listener' })}
                  className="bg-brand-card border border-brand-border rounded-lg px-2.5 py-1 text-xs text-brand-text focus:outline-none focus:border-brand-gold/50 disabled:opacity-50 cursor-pointer"
                >
                  <option value="listener">Listener</option>
                  <option value="admin">Admin</option>
                </select>
                {u.role === 'admin' && (
                  <span title="Administrator Privileges">
                    <Shield size={16} className="text-brand-gold flex-shrink-0" />
                  </span>
                )}
              </div>

              <span className="text-xs text-brand-muted hidden sm:block tabular-nums">
                {new Date(u.created_at).toLocaleDateString()}
              </span>
            </div>
          ))
        )}
      </div>

      <Modal isOpen={showInvite} onClose={() => setShowInvite(false)} title="Invite Friend to MY MUSIC">
        <div className="space-y-4">
          <p className="text-xs text-brand-muted">
            Create an invitation for a trusted friend or family member. They will receive access to stream all published music with listener permissions.
          </p>
          <Input
            label="Friend's Name"
            placeholder="e.g. John Doe"
            value={inviteUsername}
            onChange={(e) => setInviteUsername(e.target.value)}
            icon={<User size={16} />}
            required
          />
          <Input
            label="Email Address"
            type="email"
            placeholder="friend@example.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            icon={<Mail size={16} />}
            required
          />
          <div className="flex gap-3 pt-3">
            <Button variant="secondary" className="flex-1" onClick={() => setShowInvite(false)}>Cancel</Button>
            <Button variant="gold" className="flex-1 font-semibold" isLoading={inviting} onClick={handleInvite}>Send Invitation</Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}
