# Installation Commands:
# pip install requests beautifulsoup4 pandas

import requests
from bs4 import BeautifulSoup
import re
import csv
import time
import random
import pandas as pd
from urllib.parse import urlparse, urljoin

# --- CONFIGURATION ---
USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/119.0.0.0 Safari/537.36"
]

def get_headers():
    """Returns random headers to avoid bot detection."""
    return {
        "User-Agent": random.choice(USER_AGENTS),
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.5",
        "Referer": "https://www.google.com/"
    }

def is_shopify(url, html_content):
    """Detects if a website is built on Shopify."""
    shopify_indicators = [
        'cdn.shopify.com',
        'Shopify.shop',
        'shopify-checkout',
        'shopify-payment-button',
        'myshopify.com'
    ]
    for indicator in shopify_indicators:
        if indicator in html_content:
            return True
    return False

def extract_emails(html_content):
    """Extracts business emails from HTML content using regex."""
    email_pattern = r'[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}'
    emails = re.findall(email_pattern, html_content)
    # Filter out common false positives and image extensions
    valid_emails = []
    for email in emails:
        if not email.lower().endswith(('.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp')):
            valid_emails.append(email.lower())
    return list(set(valid_emails))

def get_contact_page_url(base_url, html_content):
    """Attempts to find a contact page link from the homepage."""
    soup = BeautifulSoup(html_content, 'html.parser')
    for link in soup.find_all('a', href=True):
        href = link['href'].lower()
        text = link.get_text().lower()
        if 'contact' in href or 'contact' in text:
            return urljoin(base_url, link['href'])
    return None

def search_stores(query, country="USA", num_results=10):
    """Searches for potential Shopify stores via DuckDuckGo with country targeting."""
    # DuckDuckGo query for shopify stores in a niche and country
    search_query = f"{query} stores {country} shopify"
    search_url = f"https://duckduckgo.com/html/?q={search_query}"
    try:
        response = requests.get(search_url, headers=get_headers(), timeout=10)
        response.raise_for_status()
        soup = BeautifulSoup(response.text, 'html.parser')
        
        links = []
        for a in soup.find_all('a', class_='result__a', href=True):
            links.append(a['href'])
        return list(set(links))[:num_results]
    except Exception as e:
        print(f"Error searching for results: {e}")
        return []

def run_lead_gen(niche, country="USA", max_leads=100):
    """Main execution function for lead generation."""
    print(f"--- Starting Lead Gen for Niche: {niche} in {country} ---")
    results = []
    store_links = search_stores(niche, country=country, num_results=int(max_leads * 1.5))
    
    processed_count = 0
    for link in store_links:
        if processed_count >= max_leads:
            break
            
        print(f"Checking: {link}...")
        try:
            # 1. Fetch Homepage
            home_resp = requests.get(link, headers=get_headers(), timeout=15)
            home_html = home_resp.text
            
            # 2. Verify Shopify
            shopify_detected = is_shopify(link, home_html)
            
            if not shopify_detected:
                print(f"  Skipping (Not Shopify): {link}")
                continue

            # 3. Extract Emails from Homepage
            emails = extract_emails(home_html)
            
            # 4. Try Contact Page
            contact_url = get_contact_page_url(link, home_html)
            if contact_url:
                print(f"  Found contact page: {contact_url}")
                try:
                    contact_resp = requests.get(contact_url, headers=get_headers(), timeout=10)
                    emails.extend(extract_emails(contact_resp.text))
                except:
                    pass
            
            unique_emails = ", ".join(list(set(emails)))
            
            lead_data = {
                "Store URL": link,
                "Email": unique_emails if unique_emails else "Not Found",
                "Shopify Detected": "Yes",
                "Country Target": country
            }
            results.append(lead_data)
            processed_count += 1
            
            # Delay to avoid blocking
            time.sleep(random.uniform(2, 5))
            
        except Exception as e:
            print(f"  Failed to process {link}: {e}")

    # 5. Save to CSV
    filename = f"shopify_leads_{country}_{niche.replace(' ', '_')}.csv"
    df = pd.DataFrame(results)
    df.to_csv(filename, index=False)
    print(f"\n--- SUCCESS: Saved {len(results)} leads to {filename} ---")

if __name__ == "__main__":
    target_niche = input("Enter store niche (e.g., jewelry, skincare): ")
    target_country = input("Enter target country (e.g., USA, UK, Australia) [USA]: ") or "USA"
    num_leads = int(input("Number of leads to attempt (default 100): ") or 100)
    run_lead_gen(target_niche, country=target_country, max_leads=num_leads)

# Run Command:
# python shopify_lead_gen.py
