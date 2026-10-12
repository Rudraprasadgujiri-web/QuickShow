
import React from 'react'
import { Link } from 'react-router-dom'
import {
  ChevronRight,
  Mail,
  Phone,
  Ticket,
  Clock3,
  Armchair,
  ShieldCheck,
  Clapperboard,
} from 'lucide-react'
import { assets } from '../assets/assets'

const Footer = () => {
  const linkStyle =
    'transition-colors duration-200 hover:text-[#F84565]'

  const features = [
    { icon: Ticket, label: <>Latest<br />Movies</> },
    { icon: Clock3, label: <>Showtimes</> },
    { icon: Armchair, label: <>Easy<br />Booking</> },
    { icon: ShieldCheck, label: <>Secure<br />Payments</> },
  ]

  return (
    <footer className="mt-24 w-full border-t border-white/10 bg-[#09090b] text-gray-400">
      <div className="mx-auto w-full max-w-[1600px] px-6 py-14 md:px-10 lg:px-14">

        {/* Main Footer */}
        <div className="grid grid-cols-1 gap-10 sm:grid-cols-2 lg:grid-cols-[2.2fr_0.9fr_1.15fr_1.1fr] lg:gap-14">

          {/* Brand Section */}
          <div className="min-w-0">
            <Link to="/" className="inline-block">
              <img
                src={assets.logo}
                alt="QuickShow"
                className="mb-5 w-36"
              />
            </Link>

            <p className="max-w-xl text-sm leading-7 text-gray-300">
              Welcome to QuickShow, your destination for booking movie
              tickets online. Discover the latest movies, explore
              showtimes, select your seats, and manage your bookings
              with ease.
            </p>

            {/* Feature Badges */}
            <div className="mt-6 flex flex-wrap gap-2 lg:flex-nowrap">
              {features.map(({ icon: Icon, label }, index) => (
                <div
                  key={index}
                  className="flex shrink-0 items-center gap-2 rounded-2xl bg-white/[0.05] px-3 py-3 transition-colors hover:bg-white/[0.09] lg:px-2 xl:px-3"
                >
                  <Icon
                    size={20}
                    strokeWidth={2}
                    className="shrink-0 text-[#F84565]"
                  />
                  <span className="text-xs leading-4 text-gray-300">
                    {label}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="mb-5 font-semibold text-white">
              Quick Links
              <span className="mt-3 block h-1 w-14 rounded-full bg-[#F84565]" />
            </h3>

            <ul className="space-y-4 text-sm leading-6">
              <li>
                <Link to="/" className={`flex items-center gap-2 ${linkStyle}`}>
                  <ChevronRight size={17} />
                  Home
                </Link>
              </li>
              <li>
                <Link to="/movies" className={`flex items-center gap-2 ${linkStyle}`}>
                  <ChevronRight size={17} />
                  Movies
                </Link>
              </li>
              <li>
                <Link to="/my-bookings" className={`flex items-center gap-2 ${linkStyle}`}>
                  <ChevronRight size={17} />
                  My Bookings
                </Link>
              </li>
              <li>
                <Link to="/favorite" className={`flex items-center gap-2 ${linkStyle}`}>
                  <ChevronRight size={17} />
                  Favorites
                </Link>
              </li>
            </ul>
          </div>

          {/* About QuickShow */}
          <div>
            <h3 className="mb-5 font-semibold text-white">
              About QuickShow
              <span className="mt-3 block h-1 w-14 rounded-full bg-[#F84565]" />
            </h3>

            <p className="max-w-xs text-sm leading-7 text-gray-300">
              Enjoy a convenient movie ticket booking experience.
              Find movies, choose showtimes, and book your seats
              in one place.
            </p>

            <Clapperboard
              size={64}
              strokeWidth={1.3}
              className="mt-6 text-[#F84565]"
            />
          </div>

          {/* Contact Section */}
          <div className="min-w-0">
            <h3 className="mb-5 font-semibold text-white">
              Get in touch
              <span className="mt-3 block h-1 w-14 rounded-full bg-[#F84565]" />
            </h3>

            <div className="space-y-5">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/[0.07]">
                  <Mail size={20} className="text-[#F84565]" />
                </div>

                <div className="min-w-0 text-sm">
                  <p className="mb-1 text-gray-500">Email</p>
                  <a
                    href="mailto:YOUR_GMAIL@gmail.com"
                    className={`break-all text-white ${linkStyle}`}
                  >
                 quickshow@gmail.com
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/[0.07]">
                  <Phone size={20} className="text-[#F84565]" />
                </div>

                <div className="min-w-0 text-sm">
                  <p className="mb-1 text-gray-500">Phone</p>
                  <a
                    href="tel:+91XXXXXXXXXX"
                    className={`break-all text-white ${linkStyle}`}
                  >
                    +91 9156754131
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Copyright Bar */}
        <div className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-7 text-center sm:flex-row sm:items-center sm:justify-between sm:text-left">
          <p className="text-sm">
            © {new Date().getFullYear()} QuickShow. All Rights Reserved.
          </p>

          <p className="text-sm">
            Developed by{' '}
            <span className="font-medium text-white">
              Rudraprasad Gujiri
            </span>
          </p>
        </div>

      </div>
    </footer>
  )
}

export default Footer
