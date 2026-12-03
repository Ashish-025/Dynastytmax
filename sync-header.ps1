# sync-header.ps1
# Copies the header from the home page (index.html) to every other page, so a change
# made to the home page header shows on the whole site:
#   - the four dropdowns (Resources, Services, Products, Industries): text, links,
#     photos and icons
#   - the company name in the header
# The other pages keep their own header styles (header-v2.css) and phone menu.
#
# Run it after changing the home page header:
#   right-click sync-header.ps1 > Run with PowerShell
# or in a terminal in this folder:
#   powershell -ExecutionPolicy Bypass -File .\sync-header.ps1

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$utf8 = New-Object System.Text.UTF8Encoding $false
$pages = @('app.html', 'contact.html', 'digital-branding-business-solutions.html',
           'mobility-vehicle-solutions.html', 'security-surveillance-infrastructure.html', 'privacy.html')

$indexHtml = [System.IO.File]::ReadAllText((Join-Path $root 'index.html'), $utf8)

# one dropdown panel from the home page: the <div class="pnav"> block after its <!-- NAME --> marker
function Get-Panel([string]$name) {
    $rx = '(?s)<!-- ' + $name + '\b.*?\n(<div class="pnav">.*?)\r?\n                </div>\r?\n                </li>'
    $m = [regex]::Match($indexHtml, $rx)
    if (-not $m.Success) { throw "Could not find the $name dropdown in index.html" }
    return $m.Groups[1].Value
}

function New-Item-Block([string]$label, [string]$panel, [string]$extra) {
    return @"
            <div class="nav-item has-dropdown hv-wide"$extra>
                <button class="nav-link dropdown-toggle" type="button"><span>$label</span><svg class="hv-chev" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.293 7.293a1 1 0 011.414 0L10 10.586l3.293-3.293a1 1 0 111.414 1.414l-4 4a1 1 0 01-1.414 0l-4-4a1 1 0 010-1.414z" clip-rule="evenodd"></path></svg></button>
                <div class="dropdown-menu hv-pnav">
$panel
                </div>
            </div>

"@ + "`n"
}

$nav = "        <nav class=""desktop-nav"" aria-label=""Main navigation"">`n" +
    (New-Item-Block 'Resources'  (Get-Panel 'RESOURCES')  '') +
    (New-Item-Block 'Services'   (Get-Panel 'SERVICES')   '') +
    (New-Item-Block 'Products'   (Get-Panel 'PRODUCTS')   ' data-pnav-products') +
    "            <div class=""nav-item"">`n                <a class=""nav-link"" href=""digital-branding-business-solutions.html#portfolio"">Projects / Portfolio</a>`n            </div>`n`n" +
    (New-Item-Block 'Industries' (Get-Panel 'INDUSTRIES') '') +
    "            <div class=""nav-item"">`n                <a class=""nav-link"" href=""contact.html"">Contact Us</a>`n            </div>`n" +
    "        </nav>"
$nav = $nav -replace "`r`n", "`n"

# company name, e.g. DYNASTY <span class="dm-max">MAX</span>
$lm = [regex]::Match($indexHtml, '<a href="/" class="logo dm-logo"[^>]*><span>(.*?)</span></a>')
if (-not $lm.Success) { throw 'Could not find the company name in the index.html header' }
$name = $lm.Groups[1].Value -replace ' class="dm-max"', ''
$logo = '<a href="index.html" class="hv-logo" aria-label="Dynasty Max home">' + $name + '</a>'

# top strip above the header: its styles and markup, exactly as on the home page
# (fonts set to what the home page really shows; "Explore now" goes to the home page)
$sm = [regex]::Match($indexHtml, '(?s)<style>\.unify-nav-banner\{.*?<div class="unify-nav-banner">.*?\n</div>')
$strip = $null
if ($sm.Success) {
    $strip = "<!-- TOP STRIP: copied from index.html by sync-header.ps1 -->`n" +
        "<style>.unify-nav-banner{--font-body:Inter,system-ui,-apple-system,sans-serif;--font-mono:ui-monospace,SFMono-Regular,Menlo,monospace}</style>`n" +
        ($sm.Value -replace 'class="unb-cta" href="/pulse/"', 'class="unb-cta" href="index.html"') +
        "`n<!-- /TOP STRIP -->"
    $strip = $strip -replace "`r`n", "`n"
} else {
    Write-Warning 'Top strip not found in index.html: strips left as they are'
}

# phone menu: the groups and rows of the home page phone menu, and its two buttons
$mm = [regex]::Match($indexHtml, '(?s)<li class="mobile-button mnav">\r?\n(.*?)\r?\n                </li>')
$ctas = [regex]::Matches($indexHtml, '<a class="mnav-cta[^"]*"[^>]*>.*?</a>')
$mnav = $null
if ($mm.Success -and $ctas.Count -gt 0) {
    $ctaLines = ($ctas | ForEach-Object { '        ' + ($_.Value -replace ' mobile-button', '') }) -join "`n"
    $mnav = "    <!-- Mobile Navigation: the home page phone menu (synced from index.html by sync-header.ps1) -->`n" +
        "    <div class=""mobile-nav hv-mnav"" id=""mobileNav"">`n" +
        "        <div class=""hv-mnav-head"" aria-hidden=""true"">$name</div>`n" +
        "        <div class=""mnav"">`n" + $mm.Groups[1].Value + "`n        </div>`n" +
        $ctaLines + "`n    </div>"
    $mnav = $mnav -replace "`r`n", "`n"
} else {
    Write-Warning 'Phone menu not found in index.html: phone menus left as they are'
}

foreach ($p in $pages) {
    $path = Join-Path $root $p
    $html = [System.IO.File]::ReadAllText($path, $utf8)
    $before = $html

    $s = $html.IndexOf('        <nav class="desktop-nav"')
    $endTag = "`n        </nav>"
    $e = if ($s -ge 0) { $html.IndexOf($endTag, $s) } else { -1 }
    if ($s -lt 0 -or $e -lt 0) { Write-Warning "$p : menu not found, skipped"; continue }
    $html = $html.Substring(0, $s) + $nav + $html.Substring($e + $endTag.Length)

    $html = [regex]::Replace($html, '<a href="index.html" class="hv-logo"[^>]*>.*?</a>', { param($m) $logo })

    if ($strip) {
        $a = $html.IndexOf('<!-- TOP STRIP:')
        $bTag = '<!-- /TOP STRIP -->'
        $b = if ($a -ge 0) { $html.IndexOf($bTag, $a) } else { -1 }
        if ($a -ge 0 -and $b -ge 0) { $html = $html.Substring(0, $a) + $strip + $html.Substring($b + $bTag.Length) }
        else { Write-Warning "$p : top strip markers not found, strip skipped" }
    }

    if ($mnav) {
        $a = $html.IndexOf('    <!-- Mobile Navigation')
        $b = if ($a -ge 0) { $html.IndexOf("`n</header>", $a) } else { -1 }
        if ($a -ge 0 -and $b -ge 0) { $html = $html.Substring(0, $a) + $mnav + $html.Substring($b) }
        else { Write-Warning "$p : phone menu not found, skipped" }
    }

    if ($html -ne $before) {
        [System.IO.File]::WriteAllText($path, $html, $utf8)
        Write-Host "updated   $p"
    } else {
        Write-Host "no change $p"
    }
}
Write-Host 'Done: the header on every page now matches index.html.'
