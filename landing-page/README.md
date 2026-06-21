# AdaptiveStudy Landing Page

A professional, animated single-page scroller landing page for the AdaptiveStudy AI-powered learning platform.

## 🎯 Features

### ✨ Animations & Effects
- **Hero Section**: Floating animation with pulsing circles and glow effects
- **Scroll Animations**: Elements fade and slide in as you scroll
- **Parallax Effect**: Background content moves at different speeds during scroll
- **Hover Effects**: Interactive cards with smooth transitions
- **Counter Animations**: Statistics display with scale-in effects
- **Smooth Scrolling**: CSS smooth scroll behavior throughout

### 📱 Sections

1. **Navigation Bar**
   - Fixed position with blur effect
   - Navigation links with smooth scrolling
   - Animated on page load

2. **Hero Section**
   - Eye-catching title with gradient and glow
   - Animated SVG graphics
   - Call-to-scroll indicator
   - Parallax background effect

3. **Features Section**
   - 4 feature cards with hover effects
   - Icons with gradient backgrounds
   - Staggered animation on scroll
   - Grid layout (responsive)

4. **How It Works Section**
   - 4-step process visualization
   - Alternating left/right animations
   - Step connectors with gradient effect
   - Clean numbered layout

5. **Benefits Section**
   - 4 benefit cards with checkmarks
   - Hover scale effects
   - Color-coded left border

6. **Statistics Section**
   - Impactful numbers display
   - Gradient background
   - Scale-in animations

7. **Call-to-Action Section**
   - Large button with gradient
   - Shadow effects
   - Subtext with trial info
   - Ready for redirect to main app

8. **Footer**
   - Links to policies and support
   - Copyright information

### 🎨 Design Features
- **Dark Modern Theme**: Slate/navy color scheme
- **Gradient Effects**: Purple/indigo gradients throughout
- **Backdrop Blur**: Modern glass-morphism effects
- **Responsive Design**: Mobile, tablet, and desktop optimized
- **Performance Optimized**: Uses CSS animations (GPU-accelerated)

### 🔧 Technical Stack
- **HTML5**: Semantic markup
- **CSS3**: Modern animations and effects
- **Vanilla JavaScript**: No dependencies required
- **Intersection Observer API**: Efficient scroll detection

## 📂 File Structure
```
landing-page/
├── index.html      # Main HTML structure
├── styles.css      # All styling and animations
├── script.js       # JavaScript interactivity
└── README.md       # This file
```

## 🚀 How to Use

### Option 1: Direct Browser Access
1. Open `index.html` in your web browser
2. Scroll to see animations in action
3. Click "Start Learning Today" button

### Option 2: Local Server (Recommended)
```bash
# Using Python 3
python -m http.server 8000

# Using Node.js (with http-server)
npx http-server

# Using Live Server (VS Code extension)
# Right-click on index.html → Open with Live Server
```

Then navigate to `http://localhost:8000` (or the port shown)

## ✅ Features Implemented

- [x] Single-page scroller layout
- [x] Smooth scroll animations
- [x] Parallax effects
- [x] Intersection Observer for performance
- [x] Responsive design
- [x] Navigation with smooth scrolling
- [x] Feature showcase cards
- [x] Process/How-it-works section
- [x] Benefits section
- [x] Statistics display
- [x] Call-to-action button
- [x] Footer with links
- [x] Mobile optimization
- [x] Dark modern theme
- [x] Gradient and glow effects

## 🎬 Scroll Animations

The page uses the Intersection Observer API to trigger animations when elements come into view:

- **Feature Cards**: Fade up with stagger effect (0.1s delay between each)
- **Benefits Section**: Slide in from left with transform effect
- **Stats Section**: Scale in effect as they become visible
- **Hero Section**: Parallax scroll with opacity fade

## 🔗 Integration

### Redirecting to Main App
In `script.js`, update the `redirectToApp()` function:

```javascript
function redirectToApp() {
    window.location.href = '/app'; // Change this to your app URL
}
```

Or if the main app is on a different domain:
```javascript
function redirectToApp() {
    window.location.href = 'https://app.adaptivestudy.com';
}
```

## 📱 Responsive Breakpoints

- **Desktop**: 1200px+ (full layout)
- **Tablet**: 768px - 1199px (grid adjustments)
- **Mobile**: 480px - 767px (2-column stats)
- **Small Mobile**: Below 480px (stacked layout)

## 🎨 Color Scheme

- **Primary**: Indigo (`#6366f1`) & Purple (`#a855f7`)
- **Background**: Slate dark (`#0f172a`, `#1e293b`)
- **Text**: Light slate (`#e2e8f0`, `#cbd5e1`)
- **Accent**: Light pink/purple gradients

## 🔮 Future Enhancements

- [ ] Add video hero section
- [ ] Add testimonials carousel
- [ ] Add FAQ accordion
- [ ] Add newsletter signup
- [ ] Add animations on mobile tap
- [ ] Dark/Light mode toggle
- [ ] Add analytics tracking


---

**Created for AdaptiveStudy** - Your AI-Powered Study Companion 🚀
