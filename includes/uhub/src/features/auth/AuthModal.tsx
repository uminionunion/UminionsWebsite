import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../components/ui/dialog';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Checkbox } from '../../components/ui/checkbox';
import { useAuth } from '../../hooks/useAuth';
import BanAppealView from './BanAppealView'; // 22.083: one appeal per ban

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'login' | 'signup';
  onSwitchMode: (mode: 'login' | 'signup') => void;
}

const AuthModal: React.FC<AuthModalProps> = ({ isOpen, onClose, mode, onSwitchMode }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [termsAgreed, setTermsAgreed] = useState(false);
  const [error, setError] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [appealToken, setAppealToken] = useState<string | null>(null); // 22.083
  const { login } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const isSignup = mode === 'signup';
    // 22.013 (Quest 87, Salem): one of email or phone is required at sign-up (the server checks too).
    if (isSignup && !email.trim() && !phoneNumber.trim()) {
      setError('Add an email or a phone number so you can get back in if you forget your password.');
      return;
    }
    const url = isSignup ? '/api/auth/signup' : '/api/auth/login';
    const body = isSignup
      ? { username, password, email, phoneNumber }
      : { username, password };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      });
      const data = await response.json();
      if (response.ok) {
        login(data);
        onClose();
      } else {
        // 13.059: the server answers with `error` (e.g. the 3-hour lock after 5 wrong passwords, the sign-up limit); ~~data.message only~~ (out of date)
        // 22.083 (Salem): a PermaBanned member with the right password sees only their chance to appeal (one appeal per ban).
        if (data.permabanned && data.appeal?.token) { setAppealToken(String(data.appeal.token)); return; }
        setError(data.error || data.message || 'An error occurred.');
      }
    } catch (err) {
      setError('Failed to connect to the server.');
    }
  };

  const termsText = `TERMS OF SERVICE AND USE:> By checking this box, you agree (that you are 18+ & agree:) to receive emails and/or text messages from the uminion union (and/or its active G.U.S (General Union Secretary)). Your email will be used for future password recovery measures and updates from the union; while your phone number will be used for future verification (required to gain access to the uminion union website) along with some union updates. Standard messaging rates may apply. COMMUNITY RULES:> There is no tolerance for objectionable content or abusive members on Uminion: no hate, harassment, threats, sexual content involving minors, spam or scams. You can report any post, message or member and block anyone. The admin reviews reports within 24 hours, removes content that breaks these rules and can ban the member who posted it. umiRO:> umiRO (the "Play umiRO?" button) is a private Ragnarok Online game server run fully and only by Salem (StorytellingSalem), in a personal capacity, as the host of a game shared with friends, family and strangers across the internet. It is a Fan Server, filled with customization, with no association tied to iRO nor Gravity. You play with your Uminion login, and your first visit downloads the game's pictures, maps, sounds and English game text into your browser. CHAT ROOMS:> Everything you write in the uHome-Hub chat rooms is public to everyone who can open that room. Each room shows only today's messages; earlier days are kept 7 days. To keep the rooms safe: everyone may send 3 messages a minute; logged-out visitors may send one message every 5 minutes, up to 1,000 characters, with no pictures or links; the same message sent to 3 rooms within 2 minutes pauses the sender for 100 seconds; a member may give the same person at most 10 thumbs-down a day; messages with certain words wait for the admin to look at them; the admin may make a room members-only for a while. A PermaBanned member may send one appeal per ban; if the admin keeps the ban, that account can no longer log in or use umiMail. Links in messages may show a preview read by our server, and Translate uses your own browser's translator. UNIONWATERFALL#11:> Job pictures and screenshots you share on TheWaterfallButton's job board are re-saved by our server before anyone sees them, which removes where the photo was taken and camera details. A Resumé you upload can be opened only by you and by businesses that bought a package, and the admin can see which business opened it. These Terms of Service & Use may evolve overtime. -Last Updated: 1/1/27`; // README-UnionWaterfall11.md W.011 (Salem B): + UNIONWATERFALL#11, was "-Last Updated: 12/31/26" // 22.084 (Salem: terms must mention what needs mentioning): + CHAT ROOMS; was "-Last Updated: 12/27/26" // 22.057 (Salem: "Add this in ... to proper place so we can pass with apple"): + COMMUNITY RULES (Apple 1.2); was "-Last Updated: 1:45am on 12/14/25"; 22.071 (Salem, 2026-12-27): + UMIRO, was "-Last Updated: 12/20/26"

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent>
        {appealToken ? <BanAppealView token={appealToken} onDone={() => { setAppealToken(null); setPassword(''); onClose(); }} /> : <>
        <DialogHeader>
          <DialogTitle>{mode === 'login' ? 'Log In' : 'Sign Up'}</DialogTitle>
          <DialogDescription>
            {mode === 'login'
              ? 'Enter your credentials to log in.'
              : 'Create an account to get started.'}
          </DialogDescription>
        </DialogHeader>
        <div className="text-center mb-4">
          {mode === 'login' ? (
            <p>
              Don't have an account?{' '}
              <Button
                variant="link"
                onClick={() => onSwitchMode('signup')}
                className="p-0 h-auto"
                style={{ background: 'transparent', border: 'none' }}
              >
                Sign Up
              </Button>
            </p>
          ) : (
            <p>
              Already have an account?{' '}
              <Button
                variant="link"
                onClick={() => onSwitchMode('login')}
                className="p-0 h-auto"
                style={{ background: 'transparent', border: 'none' }}
              >
                Log In
              </Button>
            </p>
          )}
        </div>
        <form onSubmit={handleSubmit}>
          <div className="grid gap-4 py-4">
            {/* Username and Password - 2 columns */}
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter username"
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label htmlFor="password">Password</Label>
                <div className="relative">
                  <Input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-500 hover:text-gray-700 transition-colors"
                    style={{ background: 'transparent', border: 'none', padding: 0, cursor: 'pointer' }}
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                      </svg>
                    ) : (
                      <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21" />
                      </svg>
                    )}
                  </button>
                </div>
              </div>
            </div>

            {/* Email and Phone Number - 2 columns (only in signup) */}
            {mode === 'signup' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="flex flex-col gap-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter email"
                    aria-describedby="contact-required-note"
                  />
                </div>
                <div className="flex flex-col gap-2">
                  <Label htmlFor="phoneNumber">Phone Number</Label>
                  <Input
                    id="phoneNumber"
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="Enter phone number"
                    aria-describedby="contact-required-note"
                  />
                </div>
                <p className="col-span-2 text-xs text-muted-foreground -mt-2" id="contact-required-note">
                  Email or phone: at least one is required, so you can get back in if you forget your password.
                  {' '}<a className="underline" href="/privacy-policy.html" target="_blank" rel="noopener">Privacy policy</a>{/* 22.016 (Quest 63) */}
                </p>
              </div>
            )}

            {/* Terms Agreement Section with Scrollable Text */}
            {mode === 'signup' && (
              <div className="flex items-start gap-3 mt-4">
                <Checkbox
                  id="terms"
                  checked={termsAgreed}
                  onCheckedChange={(checked) => setTermsAgreed(checked === true)}
                  className="mt-1 flex-shrink-0"
                />

                {/* Scrollable Text Container - 2 lines visible with scroll */}
                <div
                  className="flex-1 h-12 overflow-y-auto border rounded px-2 py-1 text-xs leading-relaxed bg-black border-gray-700"
                  style={{
                    scrollbarColor: '#888 #1f1f1f',
                    scrollbarWidth: 'thin',
                  }}
                >
                  <span
                    onClick={() => setTermsAgreed((prev) => !prev)}
                    className="cursor-pointer inline-block text-gray-400 hover:text-gray-300 transition-colors"
                  >
                    {termsText}
                  </span>
                </div>
              </div>
            )}

            {error && <p className="text-red-500 text-sm text-center">{error}</p>}
          </div>
          <DialogFooter>
            <Button
              type="submit"
              disabled={mode === 'signup' && !termsAgreed}
              className={`${
                mode === 'signup' && !termsAgreed
                  ? 'bg-gray-400 text-gray-600 cursor-not-allowed hover:bg-gray-400'
                  : 'uhub-orange-shine bg-orange-500 hover:bg-orange-600'
              }`}
            >
              {mode === 'login' ? 'Log In' : 'Sign Up'}
            </Button>
          </DialogFooter>
        </form>
        </>}
      </DialogContent>
    </Dialog>
  );
};

export default AuthModal;
