import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Mail, CheckCircle2, ChevronDown, Send } from 'lucide-react';
import { publicApi } from '../api/endpoints';
import { ApiClientError } from '../api/client';
import { useToast } from '../context/ToastContext';
import { Button, Card, Input, Select } from '../components/ui/Primitives';

const FAQS = [
  {
    q: 'Can I test the entire irrigation dashboard without physical ESP32 hardware?',
    a: 'Yes. HydroRoot SmartDrip includes a built-in soil evapotranspiration and drip physics simulator that feeds the exact same hysteresis controller and database.',
  },
  {
    q: 'How do capacitive sensors avoid corrosion compared to resistive probes?',
    a: 'Capacitive probes measure dielectric permittivity changes across an insulated PCB without passing direct DC current through exposed copper.',
  },
  {
    q: 'What happens if a soil probe disconnects or Wi-Fi drops mid-watering?',
    a: 'Out-of-range ADC values immediately trigger FAULT_LOCKED (valve OFF), and every cycle is bounded by max_runtime_sec plus ESP32 NVS offline failsafes.',
  },
  {
    q: 'How are different user roles restricted in the interface?',
    a: 'Admins access /admin and global controls, Operators manage zones and valves, Agronomists tune thresholds, Technicians calibrate and test pulses, and Viewers have read-only access.',
  },
];

export function ContactPage() {
  const [searchParams] = useSearchParams();
  const { showToast } = useToast();

  const serviceParam = searchParams.get('service');
  const categoryParam = searchParams.get('category');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [category, setCategory] = useState(categoryParam || (serviceParam ? 'Commercial Quote' : 'General Inquiry'));
  const [subject, setSubject] = useState(serviceParam ? `Inquiry: ${serviceParam}` : '');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [ticketRef, setTicketRef] = useState<string | null>(null);
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  useEffect(() => {
    document.title = 'Contact | HydroRoot SmartDrip';
  }, []);

  const validate = () => {
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = 'Name must be at least 2 characters.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errs.email = 'Please enter a valid email address.';
    if (subject.trim().length < 4) errs.subject = 'Subject must be at least 4 characters.';
    if (message.trim().length < 15) errs.message = 'Message must be at least 15 characters.';
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSubmitting(true);
    try {
      const res = await publicApi.submitContact({
        name: name.trim(),
        email: email.trim(),
        category,
        subject: subject.trim(),
        message: message.trim(),
      });
      setTicketRef(res.ticket_ref);
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
      setErrors({});
      showToast('success', 'Inquiry submitted', `Reference ticket: ${res.ticket_ref}`);
    } catch (err) {
      if (err instanceof ApiClientError) {
        showToast('error', 'Submission failed', err.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8 space-y-10">
      <div className="max-w-2xl">
        <span className="text-xs font-bold uppercase tracking-[0.2em] text-[#C2593F]">Support &amp; Consultation</span>
        <h1 className="mt-1 text-3xl font-extrabold text-[#1F1916]">Contact HydroRoot Engineering</h1>
        <p className="mt-2 text-sm text-[#5C524B]">
          Submit hardware integration questions, calibration requests, or deployment inquiries. Every message is stored in the database with a tracking ticket.
        </p>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <Card className="p-6 sm:p-8">
            {ticketRef && (
              <div className="mb-6 flex items-start gap-3 rounded-xl border border-[#E7C0B3] bg-[#FDF6F3] p-4 text-sm text-[#742F1F]">
                <CheckCircle2 className="h-5 w-5 text-[#C2593F] shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-[#1F1916]">Inquiry Logged Successfully — Ticket {ticketRef}</p>
                  <p className="mt-0.5 text-xs text-[#5C524B]">
                    Administrators can review and update this ticket directly inside the Admin Console Inbox.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Your Name"
                  required
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Aarav Patel"
                  error={errors.name}
                />
                <Input
                  label="Email Address"
                  type="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="you@farm.io"
                  error={errors.email}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Select label="Topic Category" value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="General Inquiry">General Inquiry</option>
                  <option value="Hardware Setup">Hardware Setup</option>
                  <option value="Sensor Calibration">Sensor Calibration</option>
                  <option value="Commercial Quote">Commercial Quote</option>
                  <option value="Bug Report">Bug Report</option>
                </Select>
                <Input
                  label="Subject"
                  required
                  value={subject}
                  onChange={e => setSubject(e.target.value)}
                  placeholder="Multi-zone greenhouse deployment"
                  error={errors.subject}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between">
                  <label htmlFor="contact-message" className="block text-sm font-medium text-[#3C332D]">
                    Message <span className="text-[#C2593F]">*</span>
                  </label>
                  <span className="text-xs text-[#6E635B] font-mono">{message.length}/2000</span>
                </div>
                <textarea
                  id="contact-message"
                  rows={5}
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                  placeholder="Describe your crop beds, valve setup, or question..."
                  className={`w-full rounded-xl border bg-[#FFFDFA] px-3.5 py-2.5 text-sm text-[#1F1916] placeholder:text-[#9A8E84] focus:outline-none focus:ring-2 ${
                    errors.message
                      ? 'border-rose-500 focus:border-rose-600 focus:ring-rose-500/20'
                      : 'border-[#DDD1C2] focus:border-[#C2593F] focus:ring-[#C2593F]/20'
                  }`}
                />
                {errors.message && <p className="text-xs font-medium text-rose-700">{errors.message}</p>}
              </div>

              <Button type="submit" loading={submitting} leftIcon={<Send className="h-4 w-4" />}>
                Submit Inquiry
              </Button>
            </form>
          </Card>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <Card className="p-6 border-[#E7C0B3] bg-[#FDF6F3]">
            <div className="flex items-center gap-3">
              <div className="rounded-xl bg-[#C2593F] p-2.5 text-[#FFFDFA]">
                <Mail className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-[#1F1916]">Direct Support Channels</h2>
                <p className="text-xs text-[#5C524B]">support@hydroroot.io &middot; Ticket SLA &lt; 24h</p>
              </div>
            </div>
          </Card>

          <Card className="p-6">
            <h2 className="text-lg font-bold text-[#1F1916] mb-4">Frequently Asked Questions</h2>
            <div className="space-y-2.5">
              {FAQS.map((item, idx) => (
                <div key={item.q} className="rounded-xl border border-[#EFE6DA] overflow-hidden bg-[#FAF7F2]">
                  <button
                    type="button"
                    aria-expanded={openFaq === idx}
                    onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left text-sm font-semibold text-[#1F1916] hover:bg-[#F3ECE2]"
                  >
                    <span>{item.q}</span>
                    <ChevronDown className={`h-4 w-4 shrink-0 text-[#C2593F] transition-transform ${openFaq === idx ? 'rotate-180' : ''}`} />
                  </button>
                  {openFaq === idx && <p className="px-4 py-3 text-xs text-[#5C524B] leading-relaxed bg-[#FFFDFA] border-t border-[#EFE6DA]">{item.a}</p>}
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
