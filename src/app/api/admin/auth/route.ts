import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import supabaseAdmin from '@/lib/supabaseAdmin';
import {
  ADMIN_COOKIE,
  adminCookieOptions,
  createAdminSession,
  requireAdmin,
} from '@/lib/adminAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const unauthorized = () =>
  NextResponse.json(
    { error: 'Invalid username or password' },
    { status: 401 }
  );

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const username =
      typeof body.username === 'string'
        ? body.username.trim()
        : '';
    const password =
      typeof body.password === 'string'
        ? body.password
        : '';

    if (
      !username ||
      !password ||
      username.length > 100 ||
      password.length > 1024
    ) {
      return unauthorized();
    }

    const { data: admin, error } = await supabaseAdmin
      .from('admins')
      .select('username, password')
      .eq('username', username)
      .maybeSingle();

    if (error) {
      console.error('Admin authentication query failed');
      return NextResponse.json(
        { error: 'Login temporarily unavailable' },
        { status: 500 }
      );
    }

    if (!admin || !admin.password) {
      return unauthorized();
    }

    const validPassword = await bcrypt.compare(
      password,
      admin.password
    );

    if (!validPassword) {
      return unauthorized();
    }

    const token = await createAdminSession(admin.username);

    const response = NextResponse.json({ success: true });
    response.cookies.set(
      ADMIN_COOKIE,
      token,
      {
        ...adminCookieOptions,
        sameSite: adminCookieOptions.sameSite as 'lax' | 'strict' | 'none',
      }
    );

    return response;
  } catch {
    return NextResponse.json(
      { error: 'Unable to process login' },
      { status: 500 }
    );
  }
}

export async function GET() {
  const authenticated = await requireAdmin();

  return NextResponse.json(
    { authenticated },
    {
      headers: {
        'Cache-Control': 'no-store',
      },
    }
  );
}

export async function DELETE() {
  const response = NextResponse.json({ success: true });

  response.cookies.set(ADMIN_COOKIE, '', {
    ...adminCookieOptions,
    sameSite: adminCookieOptions.sameSite as 'lax' | 'strict' | 'none',
    maxAge: 0,
  });

  return response;
}
