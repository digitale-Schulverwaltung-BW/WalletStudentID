#!/usr/bin/env bash
# Test that POST /v1/passes/bulk rejects requests with > 500 items (expects HTTP 422).
#
# Usage:
#   API_KEY=your_key ./scripts/test-bulk-limit.sh
#   API_KEY=your_key BASE_URL=https://example.com ./scripts/test-bulk-limit.sh

BASE_URL="${BASE_URL:-http://localhost:3000}"
API_KEY="${API_KEY:-FILL_IN_YOUR_API_KEY}"

# Build JSON body with 501 minimal student items
ITEMS=$(python3 -c "
import json, sys
items = [
  {
    'external_id': f'test-limit-{i}',
    'student': {
      'first_name': 'Test',
      'last_name': 'Student',
      'student_shortcode': f'TS{i:04d}',
      'birthdate': '2000-01-01',
      'valid_from': '2025-09-01T00:00:00Z',
      'valid_until': '2026-08-31T23:59:59Z',
      'school_name': 'Test University',
      'school_url': 'https://example.com',
      'verification_url': 'https://example.com/verify'
    }
  }
  for i in range(501)
]
print(json.dumps({'items': items}))
")

echo "Sending 501 items to ${BASE_URL}/v1/passes/bulk ..."
echo

HTTP_STATUS=$(curl -s -o /tmp/bulk-limit-response.json -w "%{http_code}" \
  -X POST "${BASE_URL}/v1/passes/bulk" \
  -H "Content-Type: application/json" \
  -H "x-api-key: ${API_KEY}" \
  -d "${ITEMS}")

echo "HTTP Status: ${HTTP_STATUS}"
echo "Response:"
cat /tmp/bulk-limit-response.json | python3 -m json.tool 2>/dev/null || cat /tmp/bulk-limit-response.json
echo

if [ "${HTTP_STATUS}" = "422" ]; then
  echo "PASS — server correctly rejected 501 items with 422"
else
  echo "FAIL — expected 422, got ${HTTP_STATUS}"
  exit 1
fi
